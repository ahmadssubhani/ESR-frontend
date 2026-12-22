import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { openApiDocument } from '@/lib/openapi/spec'

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}

/** Serves the hand-maintained OpenAPI document (src/lib/openapi/spec.ts) with the current host listed first. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin
  const otherServers = openApiDocument.servers.filter((server) => server.url !== origin)
  return jsonApi(request, {
    ...openApiDocument,
    servers: [{ url: origin, description: 'Current host' }, ...otherServers],
  })
}
