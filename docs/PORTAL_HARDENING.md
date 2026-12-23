# Restaurant portal hardening: database steps and open issues

Migrations live in this repo only (`supabase/migrations`). They are applied by hand in the Supabase
SQL editor, not with `supabase db push` (most schema changes were made by hand, so the migration
history is incomplete). Each step has an undo script in `supabase/rollbacks`.

## Order

| Step | File | When | Undo |
|---|---|---|---|
| 0 | `supabase/inspect/20261222_pre_migration_inspection.sql` | before anything (read-only) | n/a |
| 1 | `20261222120000_portal_hardening_part1.sql` | **before** deploying the new main site | `…part1.rollback.sql` |
| 2 | deploy the main site (and admin panel) | after part 1: the new code reads `offers.approval_state` and `notifications`, which part 1 creates | redeploy the previous version |
| 3 | `20261222130000_portal_hardening_part2.sql` | **after** the new main site is live | `…part2.rollback.sql` |
| 4 | `20261222140000_storage_hardening_part3.sql` | after the main site with the review-photo path fix is live | `…part3.rollback.sql` |

Every policy a step drops is first copied into `esr_private.policy_backup` (not exposed through the
API); the undo scripts recreate policies from there exactly as they were live.

## Shared values (both repos)

| Column | Values |
|---|---|
| `offers.approval_state` | `pending`, `approved`, `rejected` (`approval_status` is kept in sync: true only when approved) |
| `offers.status` | `active`, `paused` |
| `user_coupons.status` | `issued`, `verified`, `expired` |
| `profiles.role` | `customer`, `restaurant`, `admin` |
| `profiles.status` | `active`, `suspended` |
| `restaurants.is_active` | owner's Active / Paused |
| `restaurants.needs_review` | admin only; `true` hides the restaurant from diners |
| `notifications.type` | `claim_created`, `claim_verified`, `review_created`, `review_reply`, `offer_submitted`, `offer_approved`, `offer_rejected`, `offer_new` |

## Who sees a restaurant

Diners see a restaurant, its public page (`/restaurants/<id>`) and its offers only when
`is_active` is true and `needs_review` is not true. The owner and admins can open a hidden page and
see it with a preview banner. Public offer lists also require the offer to be approved, active,
redeemable and within its dates.

## Open issues (not fixed by these migrations)

1. **Profile privacy.** The policy "Authenticated users can view community profiles" lets any
   signed-in user read every profile row, including email and phone. Reviewer names and avatars are
   what the site needs; a fix should expose only `id, full_name, image_url` publicly (a view or
   column grants) and keep email/phone to the owner and admins.
2. **Legacy `claimed_vouchers` table** (6 rows) duplicates `user_coupons`. Left untouched.
3. **Admin uploads to `restaurant-images`** (offer and restaurant images in the admin panel) are now
   limited to 1 MB and JPG / PNG / WebP by the bucket settings.
4. **Push notification when an admin approves an offer**: the main site sends pushes only for
   approved offers; the admin panel's approve action must trigger it (planned in the admin step).
5. **Claimed vouchers keep their terms** (resolved in part 1, section 5b): each claim saves the
   discount, minimum bill, maximum saving and expiry when it is created. Verify code uses them even
   if the offer is later edited, paused or awaiting approval; only an ESR rejection blocks them.
6. **`NEXT_PUBLIC_DEMO_MODE`** is no longer read by the code; it can be removed from the Vercel
   environment and `.env.local`.

## Discounts, part 4 (2026-12-23) (limits removed in part 5)

- Every visible restaurant has a discount. Its own approved, live offer if it has one; otherwise the
  **ESR default discount**: a random percentage off the total bill (5–25% by default), coupon valid
  60 minutes. The default offer row (`offers.is_esr_default`) is created the first time a diner avails
  it, never listed publicly, and cannot be edited by the owner.
- **Avail discount** = a new review (stars + at least 10 characters) → coupon `ESR-12345`.
  One coupon per diner per restaurant every 24 hours (from when it is issued), at most 5 a day;
  one review per diner per restaurant per 24 hours. The database enforces both (part 4 triggers).
- Short codes repeat over time: unique per restaurant among the last 30 days; verify-code looks
  only at the restaurant's newest claim with that code.
- The admin changes the range, coupon minutes, waiting hours and the daily promo in
  Admin → Discount settings (`esr_settings`), and can send a promo push ("Up to 25% off at …").
- SQL: `supabase/migrations/20261223120000_discounts_part4.sql`, undo in `supabase/rollbacks/`,
  checks in `supabase/inspect/20261223_part4_verify.sql`. Run part 4 before deploying this code.

## Discounts, part 5 (2026-12-23): no limits

- No waiting time and no daily cap: a diner can get as many coupons as they like at any restaurant.
  Each coupon still needs its own review (overall rating from a dropdown + at least 10 characters).
- Coupons do not expire after an hour. A coupon stays valid until its offer ends; the ESR default
  offer runs to 2099, shown to diners as "No expiry date". `esr_settings.default_coupon_minutes` and
  `claim_cooldown_hours` are no longer used (columns kept).
- After Avail discount the diner lands on **My discounts & vouchers** (`/user/vouchers`): Awaiting
  verification (code + Show voucher), Verified (bill, saving, paid) or Expired. The page refreshes
  every 15 seconds while a code is waiting, so it turns Verified soon after the restaurant verifies it.
- Codes are never reused at the same restaurant (they used to be unique for 30 days only).
- Old offer links (`/user/offers/{id}`) open the offer's restaurant page.
- SQL: `supabase/migrations/20261223180000_discounts_part5_no_limits.sql` (removes the two part 4
  waiting-time rules; no data changes). Safe before or after deploying. Undo in `supabase/rollbacks/`.
