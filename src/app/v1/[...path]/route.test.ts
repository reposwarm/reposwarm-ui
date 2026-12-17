// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import * as route from './route'
import { DELETE, GET, PATCH, POST, PUT } from './route'
// The HEAD handler Next builds for this route (it has no HEAD export): the GET
// export, called with method HEAD. Taken from Next itself, not re-written here.
import { autoImplementMethods } from 'next/dist/server/route-modules/app-route/helpers/auto-implement-methods'

// route.ts reads REPOSWARM_API_URL when it loads, so set it before the import runs.
vi.hoisted(() => { process.env.REPOSWARM_API_URL = 'http://api.internal:3000' })

const UI = 'http://ui.local:3000'
const FAKE_TOKEN = 'fake-test-token'

type Call = { url: string; init: RequestInit }
let calls: Call[]
let upstreamHeaders: Record<string, string>

beforeEach(() => {
  calls = []
  upstreamHeaders = { 'Content-Type': 'application/json' }
  process.env.API_BEARER_TOKEN = FAKE_TOKEN
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init })
    return new Response('{"data":"ok"}', { status: 200, headers: upstreamHeaders })
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.API_BEARER_TOKEN
})

const HEAD = autoImplementMethods(route as Parameters<typeof autoImplementMethods>[0]).HEAD
const HANDLERS = { GET, HEAD, POST, PUT, PATCH, DELETE }

// Next hands the handler the catch-all segments already percent-decoded once.
function decodedSegments(rawPath: string): string[] {
  return rawPath.split('/').map(s => decodeURIComponent(s))
}

async function call(method: keyof typeof HANDLERS, rawPath: string, headers: Record<string, string> = {}, query = '') {
  const req = new NextRequest(`${UI}/v1/${rawPath}${query}`, {
    method,
    headers: { host: 'ui.local:3000', ...headers },
    body: method === 'GET' || method === 'HEAD' ? undefined : '{}',
  })
  return HANDLERS[method](req, { params: Promise.resolve({ path: decodedSegments(rawPath) }) })
}

function upstreamPath(i = 0) {
  return new URL(calls[i].url).pathname
}

function sentHeaders(i = 0) {
  return new Headers(calls[i].init.headers)
}

describe('/v1 proxy: path stays inside /v1', () => {
  it.each([
    ['encoded slash', '..%2F..%2Fadmin'],
    ['lower-case encoded slash', '..%2f..%2fadmin'],
    ['encoded slash inside a name', 'repos%2F..%2F..%2Fadmin'],
    ['dot-dot segment', 'repos/../../admin'],
    ['single dot segment', 'repos/./x'],
    ['double encoding', '..%252F..%252Fadmin'],
    ['encoded backslash', '..%5C..%5Cadmin'],
    ['lower-case encoded backslash', '..%5c..%5cadmin'],
    ['encoded dots', '%2e%2e%2F%2e%2e%2Fadmin'],
    ['NUL byte', 'repos%00'],
    ['empty segment', 'repos//x'],
  ])('%s → 400 and no upstream call', async (_name, rawPath) => {
    for (const method of ['GET', 'POST', 'DELETE'] as const) {
      const res = await call(method, rawPath)
      expect(res.status).toBe(400)
    }
    expect(calls).toHaveLength(0)
  })

  it('keeps ordinary paths and query strings, re-encoding segments', async () => {
    await call('GET', 'workflows', {}, '?pageSize=10&q=a%2Fb')
    expect(calls[0].url).toBe('http://api.internal:3000/v1/workflows?pageSize=10&q=a%2Fb')
    await call('GET', 'wiki/my%20repo/overview')
    expect(upstreamPath(1)).toBe('/v1/wiki/my%20repo/overview')
    await call('GET', 'repos/a%3Fb%23c')
    expect(upstreamPath(2)).toBe('/v1/repos/a%3Fb%23c')
  })

  it('a very long path still stays under /v1', async () => {
    const long = Array.from({ length: 200 }, () => 'x'.repeat(40)).join('/')
    await call('GET', long)
    expect(upstreamPath()).toBe(`/v1/${long}`)
  })
})

describe('/v1 proxy: header allow-list', () => {
  it('never forwards other cookies or hop-by-hop headers', async () => {
    await call('GET', 'repos', {
      cookie: 'session=other; tracking=abc',
      connection: 'keep-alive, x-foo',
      'keep-alive': 'timeout=5',
      'proxy-authorization': 'Basic Zm9vOmJhcg==',
      te: 'trailers',
      upgrade: 'websocket',
      'x-forwarded-for': '1.2.3.4',
      'x-foo': 'bar',
      accept: 'application/json',
    })
    const h = sentHeaders()
    for (const name of ['cookie', 'connection', 'keep-alive', 'proxy-authorization', 'te', 'upgrade', 'x-forwarded-for', 'x-foo', 'host']) {
      expect(h.has(name), name).toBe(false)
    }
    expect(h.get('accept')).toBe('application/json')
  })

  it('keeps token injection as today: caller Authorization wins, else server token', async () => {
    await call('GET', 'repos')
    expect(sentHeaders(0).get('authorization')).toBe(`Bearer ${FAKE_TOKEN}`)
    await call('GET', 'repos', { authorization: 'Bearer caller-token' })
    expect(sentHeaders(1).get('authorization')).toBe('Bearer caller-token')
  })

  it('forwards only the sign-in cookie out of several', async () => {
    await call('GET', 'repos', { cookie: 'a=1; reposwarm-ui-auth=fake-cookie-jwt; b=2; reposwarm-ui-authx=3' })
    expect(sentHeaders().get('cookie')).toBe('reposwarm-ui-auth=fake-cookie-jwt')
  })

  it('a repeated sign-in cookie sends the last value, as the API reads it', async () => {
    await call('GET', 'repos', { cookie: 'reposwarm-ui-auth=first; reposwarm-ui-auth=last' })
    expect(sentHeaders().get('cookie')).toBe('reposwarm-ui-auth=last')
  })

  // The API reads Authorization first and the cookie only when there is no
  // Bearer header. Same caller as main in each of the three setups.
  it('setup: server token only → Bearer server token, no cookie', async () => {
    await call('GET', 'repos')
    expect(sentHeaders().get('authorization')).toBe(`Bearer ${FAKE_TOKEN}`)
    expect(sentHeaders().get('cookie')).toBeNull()
  })

  it('setup: cookie only (no API_BEARER_TOKEN) → cookie, no Authorization', async () => {
    delete process.env.API_BEARER_TOKEN
    await call('GET', 'repos', { cookie: 'reposwarm-ui-auth=fake-cookie-jwt' })
    expect(sentHeaders().get('authorization')).toBeNull()
    expect(sentHeaders().get('cookie')).toBe('reposwarm-ui-auth=fake-cookie-jwt')
  })

  it('setup: both set → Bearer server token (wins at the API) plus the cookie', async () => {
    await call('GET', 'repos', { cookie: 'reposwarm-ui-auth=fake-cookie-jwt' })
    expect(sentHeaders().get('authorization')).toBe(`Bearer ${FAKE_TOKEN}`)
    expect(sentHeaders().get('cookie')).toBe('reposwarm-ui-auth=fake-cookie-jwt')
  })

  it('does not follow an upstream redirect', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init })
      return new Response(null, { status: 302, headers: { Location: 'http://api.internal:3000/admin' } })
    }))
    const res = await call('GET', 'repos')
    expect(calls).toHaveLength(1)
    expect(calls[0].init.redirect).toBe('manual')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBeNull()
  })

  it('forwards Content-Type on writes', async () => {
    await call('POST', 'repos', { 'content-type': 'application/json' })
    expect(sentHeaders().get('content-type')).toBe('application/json')
  })

  it('passes only allow-listed response headers back', async () => {
    upstreamHeaders = {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Set-Cookie': 'evil=1',
      'Cache-Control': 'no-store',
      Connection: 'close',
      'X-Powered-By': 'Express',
    }
    const res = await call('GET', 'wiki/r/raw')
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(res.headers.get('x-powered-by')).toBeNull()
    expect(res.headers.get('connection')).toBeNull()
  })
})

describe('/v1 proxy: empty responses', () => {
  it.each([204, 304])('upstream %i passes through without a body', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })))
    const res = await call('DELETE', 'tokens/tok-1')
    expect(res.status).toBe(status)
    expect(await res.text()).toBe('')
  })
})

describe('/v1 proxy: cross-origin writes', () => {
  it.each([
    ['foreign Origin', { origin: 'https://evil.example' }],
    ['foreign Origin, text/plain', { origin: 'https://evil.example', 'content-type': 'text/plain' }],
    ['Origin: null', { origin: 'null' }],
    ['Sec-Fetch-Site cross-site', { 'sec-fetch-site': 'cross-site' }],
    ['Sec-Fetch-Site same-site', { 'sec-fetch-site': 'same-site', origin: 'http://other.ui.local:3000' }],
    ['matching Origin but browser says cross-site', { origin: UI, 'sec-fetch-site': 'cross-site' }],
    ['Origin with same host, other port', { origin: 'http://ui.local:4000' }],
    ['Sec-Fetch-Site same-site, matching Origin', { 'sec-fetch-site': 'same-site', origin: UI }],
    ['Sec-Fetch-Site none, foreign Origin', { 'sec-fetch-site': 'none', origin: 'https://evil.example' }],
    ['X-Forwarded-Host: only the first value counts', { 'x-forwarded-host': 'ui.local:3000, evil.example', origin: 'https://evil.example' }],
  ])('%s → 403 and no upstream call', async (_name, headers) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const res = await call(method, 'services/api/restart', headers)
      expect(res.status).toBe(403)
    }
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['same Origin', { origin: UI }],
    ['same Origin, Sec-Fetch-Site same-origin', { origin: UI, 'sec-fetch-site': 'same-origin' }],
    ['no Origin (CLI, curl)', {}],
    ['Host rewritten by a proxy, X-Forwarded-Host kept', { origin: 'https://ui.example.com', host: 'ui:3000', 'x-forwarded-host': 'ui.example.com' }],
    ['Host rewritten, browser says same-origin', { origin: 'https://ui.example.com', host: 'ui:3000', 'sec-fetch-site': 'same-origin' }],
  ])('%s → forwarded', async (_name, headers) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const res = await call(method, 'services/api/restart', headers)
      expect(res.status).toBe(200)
    }
    expect(calls).toHaveLength(4)
    expect(calls.map(c => c.init.method)).toEqual(['POST', 'PUT', 'PATCH', 'DELETE'])
  })

  it('GET from a foreign Origin still works (reads are not blocked)', async () => {
    const res = await call('GET', 'health', { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })
    expect(res.status).toBe(200)
    expect(calls).toHaveLength(1)
  })
})

describe('/v1 proxy: every call the UI pages make still passes', () => {
  // From grep of apiFetch / apiFetchJson in src (pages, hooks, components).
  const UI_CALLS: [keyof typeof HANDLERS, string, string][] = [
    ['GET', 'health', ''],
    ['GET', 'config', ''],
    ['GET', 'infrastructure', ''],
    ['GET', 'providers', ''],
    ['GET', 'repos', ''],
    ['POST', 'repos', ''],
    ['GET', 'repos/my-repo', ''],
    ['PATCH', 'repos/my-repo', ''],
    ['DELETE', 'repos/my-repo', ''],
    ['POST', 'repos/discover', ''],
    ['POST', 'investigate/single', ''],
    ['POST', 'investigate/daily', ''],
    ['GET', 'workflows', '?pageSize=10'],
    ['GET', 'workflows', '?pageSize=100'],
    ['GET', 'workflows/investigate-single-my-repo-1', '?runId=abc'],
    ['GET', 'workflows/investigate-single-my-repo-1/history', '?runId=abc'],
    ['POST', 'workflows/investigate-single-my-repo-1/terminate', ''],
    ['GET', 'wiki', ''],
    ['GET', 'wiki/my-repo', ''],
    ['GET', 'wiki/my-repo/raw', ''],
    ['GET', `wiki/my-repo/${encodeURIComponent('data models')}`, ''],
    ['GET', 'tokens', ''],
    ['POST', 'tokens', ''],
    ['DELETE', 'tokens/tok-1', ''],
  ]

  it.each(UI_CALLS)('%s /v1/%s%s from the UI page is forwarded unchanged', async (method, rawPath, query) => {
    const res = await call(method, rawPath, method === 'GET' ? {} : { origin: UI, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, query)
    expect(res.status).toBe(200)
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0].url).href).toBe(`http://api.internal:3000/v1/${rawPath}${query}`)
    expect(calls[0].init.method).toBe(method)
  })
})

describe('/v1 proxy: wiki repo names with / or % (R6-1)', () => {
  const huge = `o/${'x'.repeat(2000)}`
  // [label, raw path segment as the UI page sends it (encodeURIComponent), the name the API must get]
  const OPENS: [string, string][] = [
    ['owner/repo', 'jonschlinkert/is-odd'],
    ['URL name', 'https://github.com/o/r'],
    ['URL name with .git and trailing slash', 'https://github.com/o/r.git/'],
    ['literal %2F in a name', 'a%2Fb'],
    ['% name (sourcehut %7E)', 'git.sr.ht~%7Euser~repo'],
    ['stray %', '100%'],
    ['name that decodes 3 more times, to a plain letter', 'a%252541'],
    ['stray % before a slash', 'a%/b'],
    ['~ key name', 'github.com~chalk~strip-ansi'],
    ['space', 'my repo/x y'],
    ['unicode', 'café/日本'],
    ['dots that are not a whole part', 'a/.b/..c/d.'],
    ['trailing slash', 'a/'],
    ['leading slash', '/a'],
    ['double slash', 'a//b'],
    ['very long name', huge],
  ]

  it.each(OPENS)('%s opens as ONE segment, the same name at the API (list, raw, section)', async (_label, name) => {
    const seg = encodeURIComponent(name)
    for (const tail of ['', '/raw', '/hl_overview']) {
      const res = await call('GET', `wiki/${seg}${tail}`)
      expect(res.status).toBe(200)
    }
    expect(calls).toHaveLength(3)
    for (const [i, tail] of [[0, []], [1, ['raw']], [2, ['hl_overview']]] as const) {
      const parts = upstreamPath(i).split('/').slice(1)
      expect(parts).toEqual(['v1', 'wiki', seg, ...tail])
      expect(decodeURIComponent(parts[2])).toBe(name)
    }
  })

  it.each([
    ['..%2F..%2Fadmin'],
    ['..%2F..'],
    ['a%2F..%2Fb'],
    ['a%2F.%2Fb'],
    ['..%2Fhealth'],
    ['%2e%2e'],
    ['%2e%2e%2Fadmin'],
    ['%2E%2E%2Fadmin'],
    ['.'],
    ['..'],
    // one decode more (double encoding)
    ['%252e%252e'],
    ['..%252F..%252Fadmin'],
    ['a%252F..%252Fb'],
    ['%252E%252E%252Fx'],
    ['x%25%2F%252e%252e'],
    // two and three decodes more
    ['%25252e%25252e'],
    ['%2525252e%2525252e'],
    // a 4th decode would still change it
    ['%252525252e'],
    ['%2525252541'],
    // backslash, control characters, empty
    ['a%5Cb'],
    ['a%5C..%5Cb'],
    ['a%255Cb'],
    ['a%00b'],
    ['a%0Ab'],
    ['a%0Db'],
    ['a%250Ab'],
    ['a%2500b'],
    ['a%7Fb'],
    ['a%257Fb'],
    [''],
  ])('wiki name %s → 400 on list, raw and section, no upstream call', async (seg) => {
    for (const tail of ['', '/raw', '/hl_overview']) {
      const res = await call('GET', `wiki/${seg}${tail}`)
      expect(res.status).toBe(400)
    }
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['section segment', 'GET', 'wiki/r/a%2Fb'],
    ['section segment with %', 'GET', 'wiki/r/a%25b'],
    ['4 segments', 'GET', 'wiki/a%2Fb/raw/x'],
    ['other route: repos', 'GET', 'repos/a%2Fb'],
    ['other route: repos with %', 'GET', 'repos/a%25b'],
    ['other route: workflows', 'GET', 'workflows/a%2Fb/history'],
    ['other first segment', 'GET', 'wikix/a%2Fb'],
    ['upper-case WIKI', 'GET', 'WIKI/a%2Fb'],
    ['nested under another route', 'GET', 'repos/wiki/a%2Fb'],
    ['POST', 'POST', 'wiki/a%2Fb'],
    ['PUT', 'PUT', 'wiki/a%2Fb'],
    ['PATCH', 'PATCH', 'wiki/a%25b/raw'],
    ['DELETE', 'DELETE', 'wiki/a%2Fb'],
  ] as const)('/ and %% stay refused outside the wiki repo name: %s', async (_label, method, rawPath) => {
    const res = await call(method, rawPath)
    expect(res.status).toBe(400)
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['3000-deep %25 nesting', `%${'25'.repeat(3000)}2e`, 400],
    ['20000 escapes', `${'%2541'.repeat(20000)}`, 200],
    ['20000 slashes', `${'a%2F'.repeat(20000)}`, 200],
  ])('%s is decided quickly (no slow input)', async (_label, seg, status) => {
    const t = performance.now()
    const res = await call('GET', `wiki/${seg}/raw`)
    expect(res.status).toBe(status)
    expect(performance.now() - t).toBeLessThan(500)
  })
})

describe('/v1 proxy: HEAD on the wiki routes', () => {
  it('Next answers HEAD with the GET handler (no HEAD export of our own)', () => {
    expect('HEAD' in route).toBe(false)
    expect(HEAD).toBe(GET)
  })

  it.each([
    ['owner/repo', 'jonschlinkert/is-odd'],
    ['URL name', 'https://github.com/o/r'],
    ['% name', 'git.sr.ht~%7Euser~repo'],
    ['plain name', 'is-odd'],
  ])('%s: HEAD on list, raw and section goes up as HEAD, one segment, no body', async (_label, name) => {
    const seg = encodeURIComponent(name)
    for (const tail of ['', '/raw', '/hl_overview']) {
      const res = await call('HEAD', `wiki/${seg}${tail}`)
      expect(res.status).toBe(200)
    }
    expect(calls).toHaveLength(3)
    for (const [i, tail] of [[0, []], [1, ['raw']], [2, ['hl_overview']]] as const) {
      expect(calls[i].init.method).toBe('HEAD')
      expect(calls[i].init.body).toBeUndefined()
      expect(upstreamPath(i).split('/').slice(1)).toEqual(['v1', 'wiki', seg, ...tail])
      expect(sentHeaders(i).get('authorization')).toBe(`Bearer ${FAKE_TOKEN}`)
    }
  })

  it('HEAD from another site is a read, not refused as a write', async () => {
    const res = await call('HEAD', 'wiki/a%2Fb/raw', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })
    expect(res.status).toBe(200)
    expect(calls).toHaveLength(1)
  })

  it.each([
    ['..%2F..%2Fadmin'],
    ['a%2F..%2Fb'],
    ['%252e%252e'],
    ['a%5Cb'],
    ['a%00b'],
    [''],
  ])('HEAD wiki name %s → 400, no upstream call', async (seg) => {
    for (const tail of ['', '/raw', '/hl_overview']) {
      expect((await call('HEAD', `wiki/${seg}${tail}`)).status).toBe(400)
    }
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['section segment', 'wiki/r/a%2Fb'],
    ['4 segments', 'wiki/a%2Fb/raw/x'],
    ['other route', 'repos/a%2Fb'],
  ])('HEAD keeps / refused outside the wiki repo name: %s', async (_label, rawPath) => {
    expect((await call('HEAD', rawPath)).status).toBe(400)
    expect(calls).toHaveLength(0)
  })
})
