// import { NextRequest } from 'next/server'
// import { jsonApi } from '@/lib/api/cors'
// import generatedSpec from '../../../../openapi/openapi.json'
// import { openApiDocument as fallbackSpec } from '@/lib/openapi/spec'

// /** Prefer `openapi/openapi.json` from `npm run mobile:api`. */
// const openApiDocument = generatedSpec?.paths ? generatedSpec : fallbackSpec

// export async function GET(request: NextRequest) {
//   return jsonApi(request, openApiDocument)
// }
import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import generatedSpec from '../../../../openapi/openapi.json'
import { openApiDocument as fallbackSpec } from '@/lib/openapi/spec'

const base: Record<string, unknown> = generatedSpec?.paths ? generatedSpec : fallbackSpec

export async function GET(request: NextRequest) {
  const spec = {
    ...base,
    servers: [
      { url: request.nextUrl.origin, description: 'Current host' },
      ...((base.servers as unknown[]) ?? []),
    ],
  }
  return jsonApi(request, spec)
}