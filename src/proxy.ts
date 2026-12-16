import { NextRequest, NextResponse } from 'next/server'

// Next decodes the catch-all segments of /v1/[...path] before the route runs.
// A bad percent-encoding ('%', '%f', '%ff', overlong UTF-8 such as '%C0%AE')
// makes that decode throw, and Next answers a bare 500. Refuse such paths here,
// before routing, with the same 400 the route gives for other unsafe paths.
export function hasBadEncoding(pathname: string): boolean {
  try {
    for (const segment of pathname.split('/')) decodeURIComponent(segment)
    return false
  } catch {
    return true
  }
}

export function proxy(req: NextRequest) {
  if (hasBadEncoding(req.nextUrl.pathname)) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }
  return NextResponse.next()
}

export const config = { matcher: '/v1/:path*' }
