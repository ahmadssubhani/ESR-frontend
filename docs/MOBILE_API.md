# ESR API for the mobile app

## Where to find everything

- **Interactive docs (try requests in the browser):** https://esr-frontend.vercel.app/api-docs
- **OpenAPI spec (import into Postman, Insomnia or a code generator):** https://esr-frontend.vercel.app/api/openapi.json
  (also committed as `openapi/openapi.json` and `openapi/openapi.yaml`)
- **Base URL:** `https://esr-frontend.vercel.app` · local: `http://localhost:3000`

## Authentication

1. `POST /api/auth/signup` creates the account. It returns no tokens.
2. `POST /api/auth/login` with `{ email, password, role }` returns `access_token` and `refresh_token`.
   `role` is `customer` (diner app) or `restaurant` (owner/staff).
3. Send `Authorization: Bearer <access_token>` on every endpoint marked with a lock in the docs.
4. When the access token expires (`expires_in` seconds), call `POST /api/auth/refresh` with `{ refresh_token }`.
5. `POST /api/auth/logout` signs out.

You can also sign in with the Supabase SDK directly. Its access token works the same way.

Errors always come back as `{ "error": "message" }` with a matching HTTP status.

## Main flows

**Discover:** `GET /api/restaurants/search` with either `lat` + `lng` (near me) or `city` (one of
`lahore, karachi, islamabad, rawalpindi, faisalabad, multan, gujranwala`), plus optional `q`, `category`,
`area` and `pageToken`. Use `GET /api/restaurants/suggest?q=` for search-as-you-type.

**Restaurant photos:** every restaurant comes with a picture: `photoUrl` in search results, and `photo_url` on
restaurants (including the `restaurants` object inside offers). It is either a full URL or a relative
`/api/restaurants/photo?...` path. Prefix relative paths with the API base URL and follow redirects.

**Restaurant page:** `GET /api/restaurants/{id}`, `GET /api/offers/by-restaurant/{id}`,
`GET /api/restaurants/{id}/menu`, `GET /api/reviews/by-restaurant/{id}`.

**Restaurant owner app:** offers (`/api/workspace/offers`), menu (`/api/workspace/menu`), discount activity
(`/api/workspace/discounts`), reviews and replies (`/api/workspace/reviews`, `/api/workspace/review-responses`), voucher verification (`/api/restaurant/verify-code`), restaurant details
(`PUT /api/restaurants/{id}`).

**Get a discount (diner):** `POST /api/coupons/claim` with `{ offer_id }` returns `voucher_code`
(e.g. `ESR-48392010`), which the diner shows at the restaurant. History: `GET /api/me/vouchers`.

**Apply a discount (restaurant staff):** `POST /api/restaurant/verify-code` with `{ code, bill_amount }`
returns `saving_amount`. Each code works once.

**Save:** `POST/DELETE /api/restaurants/{id}/follow`, `GET /api/saved`.

**Reviews and feed:** `POST /api/reviews`, `POST /api/reviews/{id}/like`, `GET/POST /api/reviews/{id}/comments`.

**Push notifications:** `POST /api/devices/register` with `{ push_token, platform }`. Tokens are stored now;
sending pushes to phones is not switched on yet.

## Keeping the docs up to date (backend team)

The spec is written by hand in `src/lib/openapi/spec.ts`. When you add, remove or change an endpoint,
update that file, then run:

```bash
npm run mobile:api
```

This exports `openapi/openapi.json` and `openapi/openapi.yaml`. The live `/api/openapi.json` always serves
the current `spec.ts`.
