import { NextRequest, NextResponse } from 'next/server'

const API_URL = process.env.REPOSWARM_API_URL || 'http://api:3000'

// Request headers the API may see. Everything else (other cookies, Host, hop-by-hop
// headers such as Connection / Keep-Alive / TE / Upgrade, X-Forwarded-*) stays here.
const REQUEST_HEADERS = ['accept', 'accept-language', 'authorization', 'content-type', 'user-agent']
// The one cookie the API accepts as a sign-in (reposwarm-api auth middleware).
const AUTH_COOKIE = 'reposwarm-ui-auth'
// Response headers the browser may see. Set-Cookie and hop-by-hop headers stay upstream.
const RESPONSE_HEADERS = ['cache-control', 'content-disposition', 'content-type', 'retry-after']

// A segment arrives percent-decoded once by Next. Refuse anything that could
// still move the path once it is joined or decoded again: '.', '..', '/', '\',
// '%' (double encoding) and control characters.
// Value of the sign-in cookie, read the way the API reads it (last one wins).
function authCookie(cookieHeader: string | null): string | null {
  let value: string | null = null
  for (const part of (cookieHeader || '').split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === AUTH_COOKIE) value = rest.join('=')
  }
  return value
}

function isSafeSegment(segment: string): boolean {
  return segment !== '' && segment !== '.' && segment !== '..' && !/[/\\%\u0000-\u001f\u007f]/.test(segment)
}

// A browser write from another site (CSRF) is refused. Tools that send no
// Origin and no Sec-Fetch-Site (the CLI, curl) are not browsers and pass.
function isCrossSiteWrite(req: NextRequest): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return false
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') return true
  const origin = req.headers.get('origin')
  if (origin === null || site === 'same-origin') return false
  // No Sec-Fetch-Site (older browser): Origin must name the host the browser used.
  // shortcut: compares host only, not scheme; a proxy that rewrites Host must keep X-Forwarded-Host.
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim().toLowerCase()
  try {
    return new URL(origin).host !== host
  } catch {
    return true // 'null' and other non-URL origins
  }
}

async function proxyToApi(req: NextRequest, params: { path: string[] }) {
  if (!params.path.every(isSafeSegment)) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }
  if (isCrossSiteWrite(req)) {
    return NextResponse.json({ error: 'Cross-origin request refused' }, { status: 403 })
  }

  const path = params.path.map(encodeURIComponent).join('/')
  const url = `${API_URL}/v1/${path}${req.nextUrl.search}`

  const headers = new Headers()
  for (const name of REQUEST_HEADERS) {
    const value = req.headers.get(name)
    if (value !== null) headers.set(name, value)
  }

  // Forward the sign-in cookie alone. As on main, the API prefers the
  // Authorization header and uses the cookie only when there is none.
  const cookie = authCookie(req.headers.get('cookie'))
  if (cookie) headers.set('cookie', `${AUTH_COOKIE}=${cookie}`)

  // Inject auth if not already present
  if (!headers.has('authorization')) {
    const token = process.env.API_BEARER_TOKEN
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  const response = await fetch(url, {
    method: req.method,
    headers,
    body: req.method !== 'GET' && req.method !== 'HEAD' ? await req.text() : undefined,
    redirect: 'manual', // never follow the API somewhere outside /v1
  })

  const data = await response.text()
  const outHeaders = new Headers({ 'Content-Type': 'application/json' })
  for (const name of RESPONSE_HEADERS) {
    const value = response.headers.get(name)
    if (value !== null) outHeaders.set(name, value)
  }
  // 204 / 205 / 304 must not carry a body, or the Response constructor throws.
  const body = [204, 205, 304].includes(response.status) ? null : data
  return new NextResponse(body, { status: response.status, headers: outHeaders })
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const params = await context.params
  return proxyToApi(req, params)
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const params = await context.params
  return proxyToApi(req, params)
}

export async function PUT(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const params = await context.params
  return proxyToApi(req, params)
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const params = await context.params
  return proxyToApi(req, params)
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const params = await context.params
  return proxyToApi(req, params)
}
