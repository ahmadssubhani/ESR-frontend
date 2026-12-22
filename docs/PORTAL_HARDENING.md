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
5. **Vouchers of an offer sent back for approval.** When an owner edits an approved offer's terms it
   returns to pending, and vouchers diners already claimed cannot be verified until ESR approves it
   again (the verify screen says so). Decide whether claimed vouchers should keep their original
   terms instead.
6. **`NEXT_PUBLIC_DEMO_MODE`** is no longer read by the code; it can be removed from the Vercel
   environment and `.env.local`.
