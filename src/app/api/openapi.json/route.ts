// // // import { NextRequest } from 'next/server'
// // // import { jsonApi } from '@/lib/api/cors'
// // // import generatedSpec from '../../../../openapi/openapi.json'
// // // import { openApiDocument as fallbackSpec } from '@/lib/openapi/spec'

// // // /** Prefer `openapi/openapi.json` from `npm run mobile:api`. */
// // // const openApiDocument = generatedSpec?.paths ? generatedSpec : fallbackSpec

// // // export async function GET(request: NextRequest) {
// // //   return jsonApi(request, openApiDocument)
// // // }
// // import { NextRequest } from 'next/server'
// // import { jsonApi } from '@/lib/api/cors'
// // import generatedSpec from '../../../../openapi/openapi.json'
// // import { openApiDocument as fallbackSpec } from '@/lib/openapi/spec'

// // const base: Record<string, unknown> = generatedSpec?.paths ? generatedSpec : fallbackSpec

// // export async function GET(request: NextRequest) {
// //   const spec = {
// //     ...base,
// //     servers: [
// //       { url: request.nextUrl.origin, description: 'Current host' },
// //       ...((base.servers as unknown[]) ?? []),
// //     ],
// //   }
// //   return jsonApi(request, spec)
// // }

// import { NextRequest } from 'next/server'
// import { jsonApi } from '@/lib/api/cors'
// import generatedSpec from '../../../../openapi/openapi.json'
// import { openApiDocument as fallbackSpec } from '@/lib/openapi/spec'

// /* eslint-disable @typescript-eslint/no-explicit-any */
// type Json = Record<string, any>

// const base: Json = (generatedSpec as Json)?.paths
//   ? (generatedSpec as Json)
//   : (fallbackSpec as unknown as Json)

// function buildSpec(origin: string): Json {
//   const spec: Json = JSON.parse(JSON.stringify(base))

//   // 1. Remove every OPTIONS (CORS preflight) operation
//   for (const p of Object.keys(spec.paths)) {
//     delete spec.paths[p].options
//   }

//   // 2. Signup: returns the new user only. No tokens (login is a separate step)
//   if (spec.paths['/api/auth/signup']?.post) {
//     spec.paths['/api/auth/signup'].post.description =
//       'Creates an account. No access_token is returned. Call POST /api/auth/login to get tokens.'
//     spec.paths['/api/auth/signup'].post.responses = {
//       '201': {
//         description: 'Account created',
//         content: {
//           'application/json': {
//             schema: {
//               type: 'object',
//               properties: {
//                 message: { type: 'string', example: 'Account created' },
//                 user: {
//                   type: 'object',
//                   properties: {
//                     id: { type: 'string', format: 'uuid' },
//                     email: { type: 'string', format: 'email' },
//                   },
//                 },
//               },
//             },
//           },
//         },
//       },
//       '400': {
//         description: 'Invalid input',
//         content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
//       },
//     }
//   }

//   // 3. Logout: button only, no request body, requires Bearer token
//   if (spec.paths['/api/auth/logout']?.post) {
//     const op = spec.paths['/api/auth/logout'].post
//     delete op.requestBody
//     op.summary = 'Logout'
//     op.description = 'Signs out the current user. Requires Authorization: Bearer <access_token>. No request body.'
//     op.security = [{ bearerAuth: [] }]
//     op.responses = {
//       '200': { description: 'Logged out' },
//       '401': {
//         description: 'Unauthorized',
//         content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
//       },
//     }
//   }

//   // 4. Current host first in the Servers dropdown
//   spec.servers = [{ url: origin, description: 'Current host' }, ...(spec.servers ?? [])]

//   return spec
// }

// export async function GET(request: NextRequest) {
//   return jsonApi(request, buildSpec(request.nextUrl.origin))
// }

import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import generatedSpec from '../../../../openapi/openapi.json'
import { openApiDocument as fallbackSpec } from '@/lib/openapi/spec'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = Record<string, any>

const base: Json = (generatedSpec as Json)?.paths
  ? (generatedSpec as Json)
  : (fallbackSpec as unknown as Json)

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
})

function jsonBody(schema: Json, example?: Json, required = true) {
  return {
    required,
    content: { 'application/json': { schema, ...(example ? { example } : {}) } },
  }
}

function buildSpec(origin: string): Json {
  const spec: Json = JSON.parse(JSON.stringify(base))
  const P = spec.paths

  // Remove every OPTIONS (CORS preflight) operation
  for (const p of Object.keys(P)) delete P[p].options

  // Signup: no token in the response, no auth needed
  if (P['/api/auth/signup']?.post) {
    const op = P['/api/auth/signup'].post
    op.security = []
    op.description = 'Creates an account. No access_token is returned. Call POST /api/auth/login to get tokens.'
    op.responses = {
      '201': {
        description: 'Account created',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                message: { type: 'string', example: 'Account created' },
                user: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    email: { type: 'string', format: 'email' },
                  },
                },
              },
            },
          },
        },
      },
      '400': errorResponse('Invalid input'),
    }
  }

  // Logout: just a button, no request body
  if (P['/api/auth/logout']?.post) {
    const op = P['/api/auth/logout'].post
    delete op.requestBody
    op.summary = 'Logout'
    op.description = 'Signs out the current user. Send the Bearer token. No request body.'
    op.security = [{ bearerAuth: [] }]
    op.responses = { '200': { description: 'Logged out' }, '401': errorResponse('Unauthorized') }
  }

  // PUT /api/profile: editable input box
  if (P['/api/profile']?.put) {
    P['/api/profile'].put.summary = 'Update my profile'
    P['/api/profile'].put.description = 'Send only the fields you want to change.'
    P['/api/profile'].put.requestBody = jsonBody(
      {
        type: 'object',
        properties: {
          full_name: { type: 'string' },
          phone: { type: 'string' },
          location: { type: 'string' },
          image_url: { type: 'string' },
        },
      },
      {
        full_name: 'Ahmad Subhani',
        phone: '+92 300 1234567',
        location: 'Lahore',
        image_url: 'https://example.com/photo.jpg',
      }
    )
  }

  // PUT /api/admin/users: change a user's role
  if (P['/api/admin/users']?.put) {
    P['/api/admin/users'].put.summary = 'Update user role'
    P['/api/admin/users'].put.requestBody = jsonBody(
      {
        type: 'object',
        required: ['user_id', 'role'],
        properties: {
          user_id: { type: 'string', format: 'uuid' },
          role: { type: 'string', enum: ['customer', 'owner', 'admin'] },
          restaurant_id: { type: 'string', format: 'uuid' },
        },
      },
      { user_id: '00000000-0000-0000-0000-000000000000', role: 'owner' }
    )
  }

  // Other PUTs: editable JSON box (edit the example fields to match your tables)
  const genericPuts: Record<string, Json> = {
    '/api/restaurants/{id}': { name: 'New restaurant name' },
    '/api/offers/{id}': { title: 'New offer title' },
    '/api/reviews/{id}': { rating: 5, comment: 'Updated review' },
  }
  for (const [path, example] of Object.entries(genericPuts)) {
    if (P[path]?.put) {
      P[path].put.requestBody = jsonBody({ type: 'object', additionalProperties: true }, example)
    }
  }

  // Remove the Flask cookie auth box
  if (spec.components?.securitySchemes) delete spec.components.securitySchemes.flaskSession
  for (const p of Object.keys(P)) {
    for (const m of Object.keys(P[p])) {
      const op = P[p][m]
      if (op?.security) op.security = op.security.filter((s: Json) => !('flaskSession' in s))
    }
  }

  // Current host first in the Servers dropdown
  spec.servers = [{ url: origin, description: 'Current host' }, ...(spec.servers ?? [])]

  return spec
}

export async function GET(request: NextRequest) {
  return jsonApi(request, buildSpec(request.nextUrl.origin))
}