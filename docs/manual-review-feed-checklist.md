# Manual review and feed verification

Use a signed-in customer account in a deployed or local app with the required Supabase migrations applied.

1. Open Foodie Feed, choose **Write a review**, select a restaurant, enter a 1–5 rating, a comment, comma-separated tags, and optionally an image. Submit it.
2. Confirm the review appears in the feed immediately. Refresh the page and confirm it still appears.
3. In Supabase, verify the `reviews` row has the current user's `user_id`, chosen `restaurant_id`, rating fields, comment, `tags`, and `is_active = true`.
4. If an image was attached, confirm it is stored in `review-images` under `<auth user UUID>/...` and that a matching `review_images` row points to its public URL.
5. Like the review. Confirm the count and pressed state change. Refresh, then confirm the state and count remain. Verify the current user's `review_likes` row exists.
6. Open comments, add a comment, refresh the feed, reopen comments, and confirm it appears. Verify the `review_comments` row has the expected `review_id`, current-user `user_id`, and body.
7. In Supabase, inspect `reviews`, `review_images`, `review_likes`, `review_comments`, and `feed_stories` directly. New feed stories should have `expires_at` later than the current time.
