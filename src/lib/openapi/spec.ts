/*
 * OpenAPI 3.0 document for the ESR REST API (web + mobile clients).
 * This file is the single source of truth: /api/openapi.json and /api-docs serve it,
 * and `npm run mobile:api` exports it to openapi/openapi.json and openapi/openapi.yaml.
 * Update it whenever an endpoint is added, removed or changes shape.
 */

type Json = Record<string, unknown>

const CITY_SLUGS = ['lahore', 'karachi', 'islamabad', 'rawalpindi', 'faisalabad', 'multan', 'gujranwala']
const CATEGORY_SLUGS = ['bbq', 'biryani', 'breakfast', 'burger', 'cafe', 'chinese', 'desserts', 'fast-food', 'karahi', 'pizza']

const bearer = [{ bearerAuth: [] }]
const publicAccess: Json[] = []

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const content = (schema: Json, example?: unknown) => ({
  'application/json': { schema, ...(example !== undefined ? { example } : {}) },
})
const ok = (description: string, schema: Json = { type: 'object', additionalProperties: true }, example?: unknown) => ({
  description,
  content: content(schema, example),
})
const list = (description: string, item: Json = { type: 'object', additionalProperties: true }) =>
  ok(description, { type: 'array', items: item })
const fail = (description: string) => ({ description, content: content(ref('Error')) })
const body = (schema: Json, example?: unknown) => ({ required: true, content: content(schema, example) })

const E401 = { '401': fail('Missing or invalid Bearer token') }
const E403 = { '403': fail('Signed in, but this account is not allowed to do this') }
const E404 = { '404': fail('Not found') }
const E400 = { '400': fail('Invalid input') }

const pathParam = (name: string, description: string) => ({
  name, in: 'path', required: true, description, schema: { type: 'string' },
})
const queryParam = (name: string, description: string, schema: Json = { type: 'string' }) => ({
  name, in: 'query', required: false, description, schema,
})
const paging = (defaultLimit = 20) => [
  queryParam('limit', `Page size (default ${defaultLimit}, max 100)`, { type: 'integer', minimum: 1, maximum: 100 }),
  queryParam('offset', 'Number of items to skip (default 0)', { type: 'integer', minimum: 0 }),
]

const tokenResponse = ok('Signed in', ref('Session'))

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'ESR REST API',
    version: '2.0.0',
    description: [
      'JSON API for the ESR web and mobile apps.',
      '',
      '**Authentication.** Call `POST /api/auth/login` (or sign in with the Supabase SDK) and send',
      '`Authorization: Bearer <access_token>` on endpoints marked with a lock. Access tokens expire;',
      'refresh them with `POST /api/auth/refresh`.',
      '',
      '**Account types.** One login can be a *customer* (diner) and/or a *restaurant* owner. The `role` sent at',
      'login chooses which side is active. Customer-only endpoints return 403 for restaurant sessions and vice versa.',
      '',
      '**Send the token on public endpoints too** when the user is signed in: reviewer and commenter names',
      '(`profiles`) are only returned to signed-in users and are `null` for anonymous requests.',
      '',
      '**Errors** always look like `{ "error": "message" }`.',
      '',
      '**Voucher flow.** Diner: `POST /api/coupons/claim` → shows `voucher_code` at the restaurant.',
      'Restaurant staff: `POST /api/restaurant/verify-code` with the code and bill amount → discount is applied once.',
    ].join('\n'),
  },
  servers: [
    { url: 'https://esr-frontend.vercel.app', description: 'Production' },
    { url: 'http://localhost:3000', description: 'Local development' },
  ],
  tags: [
    { name: 'Auth', description: 'Sign up, sign in, tokens' },
    { name: 'Profile', description: 'The signed-in user' },
    { name: 'Restaurants', description: 'Discovery, search and restaurant details' },
    { name: 'Offers', description: 'Discounts published by restaurants' },
    { name: 'Vouchers', description: 'Claiming and redeeming discount codes' },
    { name: 'Saved', description: 'Saved restaurants and offers' },
    { name: 'Reviews', description: 'Reviews, likes and comments (the foodie feed)' },
    { name: 'Feed', description: 'Short-lived stories' },
    { name: 'Notifications', description: 'Push notification registration' },
    { name: 'Restaurant workspace', description: 'Endpoints for restaurant owner accounts' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Supabase access token' },
    },
    schemas: {
      Error: { type: 'object', required: ['error'], properties: { error: { type: 'string' } } },
      Session: {
        type: 'object',
        properties: {
          access_token: { type: 'string' },
          refresh_token: { type: 'string' },
          expires_in: { type: 'integer', description: 'Seconds until access_token expires' },
          token_type: { type: 'string', example: 'bearer' },
          user: { type: 'object', additionalProperties: true },
        },
      },
      Profile: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string' },
          full_name: { type: 'string', nullable: true },
          phone: { type: 'string', nullable: true },
          gender: { type: 'string', nullable: true, enum: ['woman', 'man', 'non_binary', 'prefer_not_to_say'] },
          image_url: { type: 'string', nullable: true },
          role: { type: 'string', enum: ['customer', 'restaurant'] },
          restaurant_id: { type: 'string', format: 'uuid', nullable: true },
          status: { type: 'string', example: 'active' },
        },
        additionalProperties: true,
      },
      Restaurant: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          address: { type: 'string', nullable: true },
          city: { type: 'string', nullable: true },
          area: { type: 'string', nullable: true },
          lat: { type: 'number', nullable: true },
          lng: { type: 'number', nullable: true },
          phone_number: { type: 'string', nullable: true },
          email: { type: 'string', nullable: true },
          category_names: { type: 'array', items: { type: 'string' } },
          tags: { type: 'array', items: { type: 'string' } },
          amenities: { type: 'array', items: { type: 'string' } },
          average_spend: { type: 'number', nullable: true, description: 'PKR per person' },
          opening_hours: { type: 'string', nullable: true },
          cover_url: { type: 'string', nullable: true },
          logo_url: { type: 'string', nullable: true },
          image_url: { type: 'string', nullable: true },
          is_active: { type: 'boolean' },
          is_featured: { type: 'boolean' },
        },
        additionalProperties: true,
      },
      Offer: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          restaurant_id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          discount_percent: { type: 'number', nullable: true },
          minimum_bill: { type: 'number', nullable: true, description: 'PKR' },
          maximum_saving: { type: 'number', nullable: true, description: 'PKR cap on the discount' },
          valid_from: { type: 'string', format: 'date-time' },
          valid_till: { type: 'string', format: 'date-time' },
          status: { type: 'string', enum: ['active', 'paused'] },
          is_redeemable: { type: 'boolean' },
          is_bumper: { type: 'boolean' },
          image_url: { type: 'string', nullable: true },
          restaurants: ref('Restaurant'),
        },
        additionalProperties: true,
      },
      Review: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          user_id: { type: 'string', format: 'uuid' },
          restaurant_id: { type: 'string', format: 'uuid' },
          offer_id: { type: 'string', format: 'uuid', nullable: true },
          comment: { type: 'string', nullable: true },
          rating_overall: { type: 'number' },
          rating_taste: { type: 'number', nullable: true },
          rating_ambiance: { type: 'number', nullable: true },
          rating_quality: { type: 'number', nullable: true },
          rating_money_value: { type: 'number', nullable: true },
          tags: { type: 'array', items: { type: 'string' } },
          created_at: { type: 'string', format: 'date-time' },
          profiles: { type: 'object', properties: { full_name: { type: 'string' }, image_url: { type: 'string', nullable: true } } },
          review_images: { type: 'array', items: { type: 'object', properties: { image_url: { type: 'string' } } } },
          review_likes: { type: 'array', items: { type: 'object', properties: { user_id: { type: 'string' } } } },
          review_responses: {
            type: 'object', nullable: true, description: 'The restaurant\'s public reply (by-restaurant and workspace lists)',
            properties: { response: { type: 'string' }, updated_at: { type: 'string', format: 'date-time' } },
          },
        },
        additionalProperties: true,
      },
      MenuItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          restaurant_id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          price: { type: 'number', description: 'PKR' },
          category: { type: 'string', nullable: true, example: 'Mains' },
          photo_url: { type: 'string', nullable: true },
          available: { type: 'boolean' },
        },
      },
      Comment: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          review_id: { type: 'string' },
          user_id: { type: 'string' },
          body: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
          profiles: { type: 'object', properties: { full_name: { type: 'string' }, image_url: { type: 'string', nullable: true } } },
        },
      },
      SearchResult: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'ESR restaurant UUID, or a Foursquare place id for places not yet in ESR' },
          restaurantId: { type: 'string', nullable: true, description: 'ESR restaurant UUID when the place is in ESR; use it with /api/restaurants/{id}' },
          name: { type: 'string' },
          address: { type: 'string' },
          city: { type: 'string', nullable: true },
          area: { type: 'string', nullable: true },
          lat: { type: 'number', nullable: true },
          lng: { type: 'number', nullable: true },
          distanceM: { type: 'integer', description: 'Metres from the search centre (near-me searches)' },
          category: { type: 'string' },
          cuisine: { type: 'string', nullable: true },
          photoUrl: { type: 'string', nullable: true },
          offer: { type: 'object', nullable: true, additionalProperties: true, description: 'Best active ESR offer, if any' },
        },
        additionalProperties: true,
      },
    },
  },
  paths: {
    // ---------------------------------------------------------------- Auth
    '/api/auth/signup': {
      post: {
        tags: ['Auth'], summary: 'Create an account', security: publicAccess,
        description: 'Creates a customer or restaurant-owner account. Returns no tokens: call `/api/auth/login` afterwards. A confirmation email may be sent depending on Supabase settings. Restaurant sign-up also creates the restaurant.',
        requestBody: body({
          type: 'object', required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string', minLength: 8 },
            full_name: { type: 'string' },
            phone: { type: 'string' },
            gender: { type: 'string', enum: ['woman', 'man', 'non_binary', 'prefer_not_to_say'] },
            role: { type: 'string', enum: ['customer', 'restaurant'], default: 'customer' },
            restaurant: {
              type: 'object', description: 'Required when role is restaurant',
              required: ['name', 'phone_number', 'city', 'area', 'address'],
              properties: {
                name: { type: 'string' }, phone_number: { type: 'string' }, city: { type: 'string' },
                area: { type: 'string' }, address: { type: 'string' },
              },
            },
          },
        }, { email: 'diner@example.com', password: 'secret123', full_name: 'Ayesha Khan', role: 'customer' }),
        responses: {
          '201': ok('Account created', { type: 'object', properties: { message: { type: 'string' }, user: { type: 'object', properties: { id: { type: 'string' }, email: { type: 'string' } } } } }),
          ...E400, '403': fail('Restaurant account suspended'), '409': fail('Already registered as this account type'),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'], summary: 'Sign in with email and password', security: publicAccess,
        requestBody: body({
          type: 'object', required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string' },
            role: { type: 'string', enum: ['customer', 'restaurant'], default: 'customer', description: 'Which side of the account to activate' },
          },
        }, { email: 'diner@example.com', password: 'secret123', role: 'customer' }),
        responses: { '200': tokenResponse, ...E400, '401': fail('Wrong email or password'), '403': fail('No account of this type for this login') },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'], summary: 'Get a new access token', security: publicAccess,
        requestBody: body({ type: 'object', required: ['refresh_token'], properties: { refresh_token: { type: 'string' } } }),
        responses: { '200': tokenResponse, ...E400, '401': fail('Invalid refresh token') },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'], summary: 'Sign out', security: bearer,
        description: 'Send the Bearer token. Optionally send `refresh_token` in the body to sign out only this device; without it all sessions are signed out.',
        requestBody: { required: false, content: content({ type: 'object', properties: { refresh_token: { type: 'string' } } }) },
        responses: { '200': ok('Signed out'), ...E401 },
      },
    },
    '/api/auth/activate-role': {
      post: {
        tags: ['Auth'], summary: 'Switch the active account type', security: bearer,
        description: 'For logins that are both a customer and a restaurant owner.',
        requestBody: body({ type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['customer', 'restaurant'] } } }),
        responses: {
          '200': ok('Activated', { type: 'object', properties: { role: { type: 'string' }, restaurant_id: { type: 'string', nullable: true } } }),
          ...E400, ...E401, ...E403,
        },
      },
    },

    // ---------------------------------------------------------------- Profile
    '/api/profile': {
      get: { tags: ['Profile'], summary: 'My profile', security: bearer, responses: { '200': ok('Profile', ref('Profile')), ...E401 } },
      put: {
        tags: ['Profile'], summary: 'Update my profile', security: bearer,
        description: 'Send only the fields you want to change. Omitted fields keep their current value.',
        requestBody: body({
          type: 'object',
          properties: {
            full_name: { type: 'string', maxLength: 100 },
            phone: { type: 'string', nullable: true },
            gender: { type: 'string', nullable: true, enum: ['woman', 'man', 'non_binary', 'prefer_not_to_say'] },
            image_url: { type: 'string', nullable: true, description: 'https URL' },
          },
        }, { full_name: 'Ayesha Khan', phone: '+92 300 1234567' }),
        responses: { '200': ok('Updated profile', ref('Profile')), ...E400, ...E401 },
      },
    },
    '/api/me/vouchers': {
      get: {
        tags: ['Vouchers'], summary: 'My claimed vouchers', security: bearer, parameters: paging(50),
        description: 'Show `voucher_code` while `status` is `issued`. After the restaurant verifies it, `status` is `verified` with `bill_amount` and `saving_amount`.',
        responses: {
          '200': list('Vouchers, newest first', {
            type: 'object',
            properties: {
              id: { type: 'string' },
              offer_id: { type: 'string' },
              voucher_code: { type: 'string', example: 'ESR-14430' },
              status: { type: 'string', enum: ['issued', 'verified', 'expired'] },
              bill_amount: { type: 'number', nullable: true },
              saving_amount: { type: 'number', nullable: true },
              used_at: { type: 'string', format: 'date-time', description: 'When the code was claimed' },
              verified_at: { type: 'string', format: 'date-time', nullable: true },
              offers: ref('Offer'),
            },
          }),
          ...E401,
        },
      },
    },
    '/api/me/reviews': {
      get: {
        tags: ['Reviews'], summary: 'Reviews I wrote', security: bearer, parameters: paging(20),
        responses: { '200': list('Reviews, newest first', ref('Review')), ...E401 },
      },
    },

    // ---------------------------------------------------------------- Restaurants
    '/api/restaurants/search': {
      get: {
        tags: ['Restaurants'], summary: 'Search restaurants (main discovery endpoint)', security: publicAccess,
        description: 'Two modes. **Near me:** send `lat` and `lng` (optionally `radius`). **City:** send `city` (optionally `area`). Combine with `q` (free text) or `category`. Results mix ESR restaurants (with offers) and other places nearby. Use `nextPageToken` as `pageToken` for the next page.',
        parameters: [
          queryParam('lat', 'Latitude for near-me search', { type: 'number' }),
          queryParam('lng', 'Longitude for near-me search', { type: 'number' }),
          queryParam('radius', 'Near-me radius in metres (100–5000, default 800)', { type: 'integer' }),
          queryParam('city', 'City slug (required when lat/lng are not sent)', { type: 'string', enum: CITY_SLUGS }),
          queryParam('area', 'Area or neighbourhood within the city, e.g. "Gulberg"'),
          queryParam('q', 'Free-text search: restaurant name, cuisine or dish (max 60 chars)'),
          queryParam('category', 'Category slug (ignored when q is sent)', { type: 'string', enum: CATEGORY_SLUGS }),
          queryParam('pageToken', 'nextPageToken from the previous page'),
        ],
        responses: {
          '200': ok('Search results', {
            type: 'object',
            properties: {
              query: { type: 'object', additionalProperties: true },
              results: { type: 'array', items: ref('SearchResult') },
              nextPageToken: { type: 'string', nullable: true },
              catalogAvailable: { type: 'boolean' },
              attribution: { type: 'string' },
            },
          }),
          ...E400, '503': fail('Search provider not configured'),
        },
      },
    },
    '/api/restaurants/suggest': {
      get: {
        tags: ['Restaurants'], summary: 'Search-as-you-type suggestions', security: publicAccess,
        description: 'Up to 8 suggestions of kind restaurant, dish or category.',
        parameters: [
          { ...queryParam('q', 'What the user has typed so far'), required: true },
          queryParam('city', 'City slug', { type: 'string', enum: CITY_SLUGS }),
          queryParam('lat', 'Latitude (limits to nearby places)', { type: 'number' }),
          queryParam('lng', 'Longitude', { type: 'number' }),
        ],
        responses: {
          '200': ok('Suggestions', {
            type: 'object',
            properties: {
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    kind: { type: 'string', enum: ['restaurant', 'dish', 'category'] },
                    name: { type: 'string' },
                    subtitle: { type: 'string' },
                    term: { type: 'string', description: 'Text to put in the search box' },
                    restaurantId: { type: 'string', nullable: true },
                  },
                },
              },
            },
          }),
          ...E400,
        },
      },
    },
    '/api/restaurants': {
      get: {
        tags: ['Restaurants'], summary: 'List active restaurants', security: publicAccess,
        parameters: [queryParam('search', 'Filter by name, city or address'), ...paging()],
        responses: { '200': list('Restaurants, newest first', ref('Restaurant')) },
      },
    },
    '/api/restaurants/featured': {
      get: { tags: ['Restaurants'], summary: 'Featured restaurants', security: publicAccess, responses: { '200': list('Restaurants', ref('Restaurant')) } },
    },
    '/api/restaurants/top-rated': {
      get: {
        tags: ['Restaurants'], summary: 'Restaurants sorted by average rating', security: publicAccess,
        responses: { '200': list('Restaurants with avg_rating and reviews_count', ref('Restaurant')) },
      },
    },
    '/api/restaurants/{id}': {
      get: {
        tags: ['Restaurants'], summary: 'Restaurant details', security: publicAccess,
        description: 'Includes categories, reviews and menu images.',
        parameters: [pathParam('id', 'Restaurant UUID')],
        responses: { '200': ok('Restaurant', ref('Restaurant')), ...E404 },
      },
      put: {
        tags: ['Restaurant workspace'], summary: 'Update my restaurant', security: bearer,
        description: 'Restaurant owners only, and only their own restaurant. Send the full set of fields: omitted optional fields are cleared.',
        parameters: [pathParam('id', 'Restaurant UUID')],
        requestBody: body({
          type: 'object', required: ['name', 'city', 'area', 'address', 'phone_number'],
          properties: {
            name: { type: 'string' }, city: { type: 'string' }, area: { type: 'string' }, address: { type: 'string' },
            phone_number: { type: 'string' }, email: { type: 'string' },
            category_names: { type: 'array', items: { type: 'string' } },
            lat: { type: 'number' }, lng: { type: 'number' },
            average_spend: { type: 'number' }, opening_hours: { type: 'string' },
            amenities: { type: 'array', items: { type: 'string' } },
            description: { type: 'string' }, image_url: { type: 'string' },
            is_active: { type: 'boolean', default: true },
          },
        }),
        responses: { '200': ok('Updated restaurant', ref('Restaurant')), ...E400, ...E401, ...E403 },
      },
    },
    '/api/restaurants/{id}/follow': {
      get: {
        tags: ['Saved'], summary: 'Is this restaurant saved?', security: bearer,
        parameters: [pathParam('id', 'Restaurant UUID, or a Foursquare place id from search')],
        responses: { '200': ok('Follow status', { type: 'object', properties: { following: { type: 'boolean' }, restaurant_id: { type: 'string' } } }), ...E401 },
      },
      post: {
        tags: ['Saved'], summary: 'Save a restaurant', security: bearer,
        description: 'For a Foursquare place id (a search result without `restaurantId`), send the place details in the body so ESR can store it. For an ESR UUID no body is needed.',
        parameters: [pathParam('id', 'Restaurant UUID, or a Foursquare place id from search')],
        requestBody: {
          required: false,
          content: content({
            type: 'object',
            properties: {
              name: { type: 'string' }, address: { type: 'string' }, city: { type: 'string' }, area: { type: 'string' },
              lat: { type: 'number' }, lng: { type: 'number' }, category: { type: 'string' },
            },
          }),
        },
        responses: { '200': ok('Saved', { type: 'object', properties: { following: { type: 'boolean' }, restaurant_id: { type: 'string' } } }), ...E400, ...E401, ...E404 },
      },
      delete: {
        tags: ['Saved'], summary: 'Unsave a restaurant', security: bearer,
        parameters: [pathParam('id', 'Restaurant UUID')],
        responses: { '200': ok('Removed', { type: 'object', properties: { following: { type: 'boolean' } } }), ...E400, ...E401, ...E404 },
      },
    },
    '/api/restaurants/{id}/menu': {
      get: {
        tags: ['Restaurants'], summary: 'Restaurant menu', security: publicAccess,
        description: 'Available dishes only, sorted by category then name. Returns an empty list for places that are not in ESR.',
        parameters: [pathParam('id', 'Restaurant UUID')],
        responses: { '200': list('Dishes', ref('MenuItem')) },
      },
    },
    '/api/restaurants/photo': {
      get: {
        tags: ['Restaurants'], summary: 'Restaurant photo (image proxy)', security: publicAccess,
        description: 'Returns image bytes. You do not build this URL yourself: use `photoUrl` values from search results as-is.',
        parameters: [{ ...queryParam('ref', 'Photo reference'), required: true }, queryParam('kind', 'legacy or new', { type: 'string', enum: ['legacy', 'new'] })],
        responses: { '200': { description: 'Image', content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } }, ...E400 },
      },
    },
    '/api/tags/{restaurantId}': {
      get: {
        tags: ['Restaurants'], summary: 'Popular tags for a restaurant', security: publicAccess,
        parameters: [pathParam('restaurantId', 'Restaurant UUID')],
        responses: { '200': list('Tags, most used first', { type: 'object', properties: { name: { type: 'string' }, no_of_times_used: { type: 'integer' } } }) },
      },
    },

    // ---------------------------------------------------------------- Offers
    '/api/offers': {
      get: {
        tags: ['Offers'], summary: 'Active offers', security: publicAccess,
        parameters: [queryParam('search', 'Filter by offer or restaurant name'), ...paging()],
        responses: { '200': list('Offers, newest first', ref('Offer')) },
      },
    },
    '/api/offers/featured': {
      get: { tags: ['Offers'], summary: 'Offers at featured restaurants', security: publicAccess, responses: { '200': list('Offers', ref('Offer')) } },
    },
    '/api/offers/bumper': {
      get: { tags: ['Offers'], summary: 'Bumper (promotional banner) offers', security: publicAccess, description: 'Bumper offers are promotional and cannot be claimed as vouchers.', responses: { '200': list('Offers', ref('Offer')) } },
    },
    '/api/offers/by-restaurant/{restaurantId}': {
      get: {
        tags: ['Offers'], summary: 'Active offers at a restaurant', security: publicAccess,
        parameters: [pathParam('restaurantId', 'Restaurant UUID')],
        responses: { '200': list('Offers', ref('Offer')) },
      },
    },
    '/api/offers/{id}': {
      get: {
        tags: ['Offers'], summary: 'Offer details', security: publicAccess,
        description: 'With a Bearer token, `is_redeemable` and `can_review` reflect the signed-in user (daily claim limit, already reviewed).',
        parameters: [pathParam('id', 'Offer UUID')],
        responses: {
          '200': ok('Offer with reviews and user-specific flags', {
            allOf: [ref('Offer'), { type: 'object', properties: { is_redeemable: { type: 'boolean' }, can_review: { type: 'boolean' }, avg_rating: { type: 'number', nullable: true } } }],
          }),
          ...E404,
        },
      },
    },

    // ---------------------------------------------------------------- Vouchers
    '/api/coupons/claim': {
      get: {
        tags: ['Vouchers'], summary: 'Discount rules and my coupon status at a restaurant', security: publicAccess,
        description: 'Without a token: the discount rules only. With a customer token: also an unused coupon that is still valid at this restaurant (`active`) and when the next coupon can be had (`next_available_at`, null if now).',
        parameters: [queryParam('restaurant_id', 'Restaurant UUID, or the Discover place id for a place not saved yet')],
        responses: {
          '200': ok('Status', {
            type: 'object',
            properties: {
              rules: { type: 'object', properties: { min_percent: { type: 'number', example: 5 }, max_percent: { type: 'number', example: 25 }, coupon_minutes: { type: 'integer', example: 60 }, cooldown_hours: { type: 'integer', example: 24 } } },
              signed_in: { type: 'boolean' },
              active: { type: 'object', nullable: true, additionalProperties: true },
              next_available_at: { type: 'string', format: 'date-time', nullable: true },
            },
          }),
        },
      },
      post: {
        tags: ['Vouchers'], summary: 'Avail discount: review the visit, get a coupon', security: bearer,
        description: 'Customer accounts only. Every coupon needs a new review (1–5 stars and at least 10 characters), which is published on the restaurant page. If the restaurant has its own approved offer, send its `offer_id` (required when it has more than one); the coupon keeps that offer\'s terms until the offer ends. Otherwise the ESR default discount applies: a random percentage off the total bill (5–25% by default) valid for 60 minutes. One coupon per restaurant every 24 hours (from when it is issued), at most 5 a day. For a Discover place that is not saved yet, send its place id as `restaurant_id` plus `place`.',
        requestBody: body({
          type: 'object',
          required: ['restaurant_id', 'review'],
          properties: {
            restaurant_id: { type: 'string' },
            offer_id: { type: 'string', format: 'uuid', nullable: true },
            review: { type: 'object', required: ['rating_overall', 'comment'], properties: { rating_overall: { type: 'integer', minimum: 1, maximum: 5 }, comment: { type: 'string', minLength: 10, maxLength: 2000 } } },
            place: { type: 'object', description: 'Only for Discover places not saved yet', properties: { name: { type: 'string' }, address: { type: 'string' }, city: { type: 'string' }, area: { type: 'string' }, lat: { type: 'number' }, lng: { type: 'number' }, category: { type: 'string' } } },
          },
        }),
        responses: {
          '201': ok('Coupon', {
            type: 'object',
            properties: {
              claimed: { type: 'boolean' },
              voucher_code: { type: 'string', example: 'ESR-14430' },
              discount_percent: { type: 'number', example: 18 },
              minimum_bill: { type: 'number', nullable: true },
              maximum_saving: { type: 'number', nullable: true },
              expires_at: { type: 'string', format: 'date-time' },
              is_default: { type: 'boolean', description: 'true for the ESR default discount' },
              restaurant_id: { type: 'string', format: 'uuid' },
              next_available_at: { type: 'string', format: 'date-time' },
              review: { type: 'object', additionalProperties: true },
              message: { type: 'string' },
            },
          }),
          ...E400, ...E401, ...E403, ...E404,
          '409': fail('The restaurant has several offers: send offer_id'),
          '429': fail('Coupon or review at this restaurant in the last 24 hours (see next_available_at), or 5 coupons today'),
        },
      },
    },

    // ---------------------------------------------------------------- Saved
    '/api/saved': {
      get: {
        tags: ['Saved'], summary: 'Everything I saved', security: bearer,
        responses: {
          '200': ok('Saved restaurants and offers', {
            type: 'object',
            properties: { restaurants: { type: 'array', items: { type: 'object', additionalProperties: true } }, offers: { type: 'array', items: { type: 'object', additionalProperties: true } } },
          }),
          ...E401,
        },
      },
    },
    '/api/wishlist': {
      get: { tags: ['Saved'], summary: 'Saved offers', security: bearer, responses: { '200': list('Saved offers'), ...E401 } },
      post: {
        tags: ['Saved'], summary: 'Save an offer', security: bearer,
        requestBody: body({ type: 'object', required: ['offer_id'], properties: { offer_id: { type: 'string', format: 'uuid' } } }),
        responses: { '201': ok('Saved'), '200': ok('Already saved'), ...E400, ...E401 },
      },
    },
    '/api/wishlist/{offerId}': {
      delete: {
        tags: ['Saved'], summary: 'Unsave an offer', security: bearer,
        parameters: [pathParam('offerId', 'Offer UUID')],
        responses: { '200': ok('Removed'), ...E400, ...E401 },
      },
    },

    // ---------------------------------------------------------------- Reviews
    '/api/reviews': {
      get: {
        tags: ['Reviews'], summary: 'Reviews (highest rated first)', security: publicAccess, parameters: paging(),
        responses: { '200': list('Reviews', ref('Review')) },
      },
      post: {
        tags: ['Reviews'], summary: 'Write a review', security: bearer,
        description: 'Customer accounts only. Ratings are 1–5; send 0 or omit a category rating to skip it. Upload images to Supabase storage first and send their https URLs.',
        requestBody: body({
          type: 'object', required: ['restaurant_id', 'rating_overall'],
          properties: {
            restaurant_id: { type: 'string', format: 'uuid' },
            offer_id: { type: 'string', format: 'uuid', nullable: true, description: 'Must belong to the restaurant' },
            comment: { type: 'string', maxLength: 2000 },
            rating_overall: { type: 'number', minimum: 1, maximum: 5 },
            rating_taste: { type: 'number', minimum: 0, maximum: 5 },
            rating_ambiance: { type: 'number', minimum: 0, maximum: 5 },
            rating_quality: { type: 'number', minimum: 0, maximum: 5 },
            rating_money_value: { type: 'number', minimum: 0, maximum: 5 },
            tags: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 40 } },
            images: { type: 'array', maxItems: 10, items: { type: 'string', description: 'https URL' } },
          },
        }, { restaurant_id: '00000000-0000-4000-8000-000000000000', comment: 'Great karahi!', rating_overall: 4.5, tags: ['karahi'] }),
        responses: { '201': ok('Created review', ref('Review')), ...E400, ...E401, ...E403, ...E404 },
      },
    },
    '/api/reviews/popular': {
      get: { tags: ['Reviews'], summary: 'Recent reviews sorted by likes', security: publicAccess, responses: { '200': list('Reviews with likes_count', ref('Review')) } },
    },
    '/api/reviews/by-restaurant/{restaurantId}': {
      get: {
        tags: ['Reviews'], summary: 'Reviews for a restaurant', security: publicAccess,
        parameters: [pathParam('restaurantId', 'Restaurant UUID')],
        responses: { '200': list('Reviews, newest first', ref('Review')) },
      },
    },
    '/api/reviews/{id}': {
      get: {
        tags: ['Reviews'], summary: 'One review', security: publicAccess,
        parameters: [pathParam('id', 'Review UUID')],
        responses: { '200': ok('Review', ref('Review')), ...E404 },
      },
    },
    '/api/reviews/{id}/like': {
      post: {
        tags: ['Reviews'], summary: 'Like or unlike a review (toggle)', security: bearer,
        parameters: [pathParam('id', 'Review UUID')],
        responses: { '200': ok('New like state', { type: 'object', properties: { liked: { type: 'boolean' } } }), ...E400, ...E401 },
      },
    },
    '/api/reviews/{id}/comments': {
      get: {
        tags: ['Reviews'], summary: 'Comments on a review (oldest first, max 100)', security: publicAccess,
        parameters: [pathParam('id', 'Review UUID')],
        responses: { '200': list('Comments', ref('Comment')) },
      },
      post: {
        tags: ['Reviews'], summary: 'Comment on a review', security: bearer,
        parameters: [pathParam('id', 'Review UUID')],
        requestBody: body({ type: 'object', required: ['body'], properties: { body: { type: 'string', minLength: 1, maxLength: 1000 } } }),
        responses: { '201': ok('Created comment', ref('Comment')), ...E400, ...E401 },
      },
    },

    // ---------------------------------------------------------------- Feed
    '/api/feed/stories': {
      get: { tags: ['Feed'], summary: 'Active stories (last 24 hours, max 40)', security: publicAccess, responses: { '200': list('Stories') } },
      post: {
        tags: ['Feed'], summary: 'Post a story', security: bearer,
        description: 'Either upload a photo/video to Supabase storage and send `media_url`, or send a public Instagram/Facebook `social_url`.',
        requestBody: body({
          type: 'object',
          properties: {
            media_url: { type: 'string' },
            media_type: { type: 'string', enum: ['image', 'video'], default: 'image' },
            social_url: { type: 'string' },
            caption: { type: 'string', maxLength: 280 },
            restaurant_id: { type: 'string', format: 'uuid' },
          },
        }),
        responses: { '201': ok('Created story'), ...E400, ...E401 },
      },
    },

    // ---------------------------------------------------------------- Notifications
    '/api/devices/register': {
      post: {
        tags: ['Notifications'], summary: 'Register a phone for push notifications', security: bearer,
        description: 'Call after login and whenever the push token changes. Note: the server stores the token; sending pushes to phones is not enabled yet.',
        requestBody: body({ type: 'object', required: ['push_token'], properties: { push_token: { type: 'string' }, platform: { type: 'string', enum: ['ios', 'android'] } } }),
        responses: { '201': ok('Registered device'), ...E400, ...E401 },
      },
    },

    // ---------------------------------------------------------------- Restaurant workspace
    '/api/workspace/offers': {
      get: {
        tags: ['Restaurant workspace'], summary: 'My restaurant\'s offers', security: bearer,
        description: 'All offers including paused and expired ones (the public endpoints only show active offers).',
        responses: { '200': list('Offers, newest first', ref('Offer')), ...E401, ...E403 },
      },
      post: {
        tags: ['Restaurant workspace'], summary: 'Create an offer', security: bearer,
        description: 'Restaurant owners only. The offer is created for the owner\'s restaurant. Active offers notify subscribed diners.',
        requestBody: body({
          type: 'object', required: ['name', 'discount_percent', 'valid_from', 'valid_till'],
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            discount_percent: { type: 'number', minimum: 1, maximum: 100 },
            minimum_bill: { type: 'number', minimum: 0, default: 0 },
            maximum_saving: { type: 'number', nullable: true, description: 'PKR cap; null for no cap' },
            valid_from: { type: 'string', format: 'date-time' },
            valid_till: { type: 'string', format: 'date-time' },
            status: { type: 'string', enum: ['active', 'paused'], default: 'active' },
          },
        }, { name: 'Karahi night', discount_percent: 25, minimum_bill: 1000, maximum_saving: 2500, valid_from: '2027-01-01', valid_till: '2027-12-31' }),
        responses: { '201': ok('Created', { type: 'object', properties: { id: { type: 'string' } } }), ...E400, ...E401, ...E403 },
      },
    },
    '/api/workspace/offers/{id}': {
      put: {
        tags: ['Restaurant workspace'], summary: 'Edit an offer', security: bearer,
        description: 'Send all fields (same body as create).',
        parameters: [pathParam('id', 'Offer UUID')],
        requestBody: body({ type: 'object', additionalProperties: true, description: 'Same fields as POST /api/workspace/offers' }),
        responses: { '200': ok('Updated'), ...E400, ...E401, ...E403, ...E404 },
      },
      patch: {
        tags: ['Restaurant workspace'], summary: 'Pause or activate an offer', security: bearer,
        parameters: [pathParam('id', 'Offer UUID')],
        requestBody: body({ type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active', 'paused'] } } }),
        responses: { '200': ok('Status updated'), ...E400, ...E401, ...E403, ...E404 },
      },
    },
    '/api/workspace/menu': {
      get: {
        tags: ['Restaurant workspace'], summary: 'My restaurant\'s dishes', security: bearer,
        description: 'Includes unavailable dishes.',
        responses: { '200': list('Dishes, newest first', ref('MenuItem')), ...E401, ...E403 },
      },
      post: {
        tags: ['Restaurant workspace'], summary: 'Add a dish', security: bearer,
        requestBody: body({ ...{
          type: 'object',
          properties: {
            name: { type: 'string', maxLength: 100 },
            price: { type: 'number', minimum: 0, description: 'PKR' },
            category: { type: 'string', maxLength: 60, nullable: true },
            description: { type: 'string', maxLength: 400, nullable: true },
            photo_url: { type: 'string', nullable: true, description: 'https URL (upload to Supabase storage first)' },
            available: { type: 'boolean', default: true },
          },
        }, required: ['name', 'price'] }, { name: 'Chicken Karahi (half)', price: 1800, category: 'Mains' }),
        responses: { '201': ok('Created dish', ref('MenuItem')), ...E400, ...E401, ...E403 },
      },
    },
    '/api/workspace/menu/{id}': {
      patch: {
        tags: ['Restaurant workspace'], summary: 'Edit a dish or mark it (un)available', security: bearer,
        description: 'Send only the fields that change, e.g. `{ "available": false }`.',
        parameters: [pathParam('id', 'Dish UUID')],
        requestBody: body({
          type: 'object',
          properties: {
            name: { type: 'string', maxLength: 100 },
            price: { type: 'number', minimum: 0, description: 'PKR' },
            category: { type: 'string', maxLength: 60, nullable: true },
            description: { type: 'string', maxLength: 400, nullable: true },
            photo_url: { type: 'string', nullable: true, description: 'https URL (upload to Supabase storage first)' },
            available: { type: 'boolean', default: true },
          },
        }, { available: false }),
        responses: { '200': ok('Updated dish', ref('MenuItem')), ...E400, ...E401, ...E403, ...E404 },
      },
      delete: {
        tags: ['Restaurant workspace'], summary: 'Delete a dish', security: bearer,
        parameters: [pathParam('id', 'Dish UUID')],
        responses: { '200': ok('Deleted'), ...E400, ...E401, ...E403, ...E404 },
      },
    },
    '/api/restaurant/verify-code': {
      post: {
        tags: ['Restaurant workspace'], summary: 'Verify a diner\'s voucher and apply the discount', security: bearer,
        description: 'Restaurant staff enter the code the diner shows and the bill before discount. The saving is calculated from the offer (percent, minimum bill, cap) and the code is marked as used.',
        requestBody: body({
          type: 'object', required: ['code', 'bill_amount'],
          properties: { code: { type: 'string', example: 'ESR-14430' }, bill_amount: { type: 'number', minimum: 0, description: 'PKR, before discount' } },
        }),
        responses: {
          '200': ok('Discount applied', { type: 'object', properties: { saving_amount: { type: 'number', description: 'PKR' } } }),
          '400': fail('Invalid code format or bill below the minimum'),
          ...E401, ...E403,
          '404': fail('Unknown code, or not for this restaurant'),
          '409': fail('Code already used'),
          '410': fail('Offer expired or paused'),
        },
      },
    },
    '/api/workspace/discounts': {
      get: {
        tags: ['Restaurant workspace'], summary: 'Discount activity (claimed vouchers)', security: bearer,
        description: '`issued` = claimed, waiting to be used at the restaurant. `verified` = used; includes bill and saving.',
        parameters: [queryParam('status', 'Filter by status', { type: 'string', enum: ['issued', 'verified'] }), ...paging(50)],
        responses: {
          '200': list('Claims, newest first', {
            type: 'object',
            properties: {
              id: { type: 'string' },
              voucher_code: { type: 'string' },
              status: { type: 'string', enum: ['issued', 'verified', 'expired'] },
              bill_amount: { type: 'number', nullable: true },
              saving_amount: { type: 'number', nullable: true },
              used_at: { type: 'string', format: 'date-time', description: 'When the diner claimed the code' },
              verified_at: { type: 'string', format: 'date-time', nullable: true },
              profiles: { type: 'object', properties: { full_name: { type: 'string' } } },
              offers: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } } },
            },
          }),
          ...E400, ...E401, ...E403,
        },
      },
    },
    '/api/workspace/reviews': {
      get: {
        tags: ['Restaurant workspace'], summary: 'Reviews of my restaurant, with my replies', security: bearer, parameters: paging(50),
        responses: { '200': list('Reviews with review_responses, newest first', ref('Review')), ...E401, ...E403 },
      },
    },
    '/api/workspace/review-responses': {
      post: {
        tags: ['Restaurant workspace'], summary: 'Publicly reply to a review', security: bearer,
        description: 'Creates or replaces the restaurant\'s reply to a review of its own restaurant.',
        requestBody: body({ type: 'object', required: ['review_id', 'response'], properties: { review_id: { type: 'string', format: 'uuid' }, response: { type: 'string', maxLength: 2000 } } }),
        responses: { '200': ok('Published'), ...E400, ...E401, ...E403, ...E404 },
      },
    },
  },
}
