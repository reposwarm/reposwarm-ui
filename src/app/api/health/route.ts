// Liveness only: the Docker HEALTHCHECK needs to know the Next.js process
// answers. It reads no backend and returns nothing about versions, env or
// config. Backend health is the API's /v1/health (proxied under /v1).
export const dynamic = 'force-static'

export function GET() {
  return Response.json({ status: 'ok' })
}
