export type Json = string | number | boolean | null | { [key: string]: Json } | Json[]
export type ProfileGender = 'woman' | 'man' | 'non_binary' | 'prefer_not_to_say'

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string | null
          full_name: string | null
          phone: string | null
          gender: ProfileGender | null
          location: string | null
          image_url: string | null
          registration_code: string | null
          role: 'customer' | 'diner' | 'owner' | 'restaurant' | 'admin'
          restaurant_id: string | null
          status: 'active' | 'suspended'
          created_at: string
          updated_at: string
        }
        Insert: Pick<Database['public']['Tables']['profiles']['Row'], 'id'> & Partial<Omit<Database['public']['Tables']['profiles']['Row'], 'id'>> & {
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Database['public']['Tables']['profiles']['Row']>
        Relationships: []
      }
      customers: {
        Row: {
          id: string
          email: string | null
          full_name: string | null
          phone: string | null
          gender: ProfileGender | null
          location: string | null
          image_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: Pick<Database['public']['Tables']['customers']['Row'], 'id'> & Partial<Omit<Database['public']['Tables']['customers']['Row'], 'id'>>
        Update: Partial<Database['public']['Tables']['customers']['Row']>
        Relationships: [
          {
            foreignKeyName: 'customers_id_fkey'
            columns: ['id']
            isOneToOne: true
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      categories: {
        Row: { id: string; name: string; created_at: string }
        Insert: { name: string }
        Update: { name?: string }
        Relationships: []
      }
      restaurants: {
        Row: {
          id: string
          owner_id: string | null
          name: string
          description: string | null
          address: string | null
          city: string | null
          area: string | null
          category_names: string[]
          average_spend: number | null
          amenities: string[]
          country: string | null
          zip_code: string | null
          phone_number: string | null
          email: string | null
          website: string | null
          opening_hours: string | null
          price_level: 'LOW' | 'MEDIUM' | 'HIGH' | null
          category_id: string | null
          category: string | null
          cuisine: string | null
          highlights: string | null
          sentiment: 'positive' | 'mixed' | 'negative' | 'neutral' | null
          list_tier: 'featured' | 'standard'
          restaurant_type: string | null
          lat: number | null
          lng: number | null
          google_place_id: string | null
          fsq_place_id: string | null
          rating: number | null
          rating_count: number | null
          phone: string | null
          google_maps_url: string | null
          photos: Json
          enriched_at: string | null
          source: string | null
          image_url: string | null
          logo_url: string | null
          cover_url: string | null
          tags: string[]
          is_featured: boolean
          is_active: boolean
          /** Set by ESR admins only; hides the restaurant from diners while true. */
          needs_review: boolean
          source_note: string | null
          dedupe_key: string | null
          geoapify_place_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: Partial<Database['public']['Tables']['restaurants']['Row']> & {
          name: string
        }
        Update: Partial<Database['public']['Tables']['restaurants']['Row']>
        Relationships: [
          {
            foreignKeyName: 'restaurants_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'restaurants_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'categories'
            referencedColumns: ['id']
          },
        ]
      }
      offers: {
        Row: {
          id: string
          restaurant_id: string
          name: string
          description: string | null
          original_price: number
          discounted_price: number
          image_url: string | null
          valid_from: string
          valid_till: string
          discount_percent: number | null
          minimum_bill: number | null
          maximum_saving: number | null
          status: 'active' | 'paused'
          /** Kept in sync with approval_state by the database (true only when approved). */
          approval_status: boolean
          approval_state: 'pending' | 'approved' | 'rejected'
          approval_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          is_bumper: boolean
          is_redeemable: boolean
          notified_at: string | null
          ending_soon_notified_at: string | null
          /** The restaurant's ESR default offer (discounts part 4): random % per coupon, never listed. */
          is_esr_default: boolean
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['offers']['Row'], 'id' | 'created_at' | 'updated_at' | 'discount_percent' | 'minimum_bill' | 'maximum_saving' | 'status' | 'notified_at' | 'ending_soon_notified_at' | 'approval_status' | 'approval_state' | 'approval_note' | 'reviewed_at' | 'reviewed_by' | 'is_esr_default'> & {
          is_esr_default?: boolean
          approval_status?: boolean
          approval_state?: 'pending' | 'approved' | 'rejected'
          approval_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          id?: string
          created_at?: string
          updated_at?: string
          discount_percent?: number | null
          minimum_bill?: number | null
          maximum_saving?: number | null
          status?: 'active' | 'paused'
          notified_at?: string | null
          ending_soon_notified_at?: string | null
        }
        Update: Partial<Database['public']['Tables']['offers']['Row']>
        Relationships: [
          {
            foreignKeyName: 'offers_restaurant_id_fkey'
            columns: ['restaurant_id']
            isOneToOne: false
            referencedRelation: 'restaurants'
            referencedColumns: ['id']
          },
        ]
      }
      push_subscriptions: {
        Row: {
          id: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          user_agent: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          user_agent?: string | null
          created_at?: string
        }
        Update: Partial<Database['public']['Tables']['push_subscriptions']['Row']>
        Relationships: []
      }
      restaurant_follows: {
        Row: { user_id: string; restaurant_id: string; created_at: string }
        Insert: { user_id: string; restaurant_id: string; created_at?: string }
        Update: never
        Relationships: []
      }
      notification_settings: {
        Row: { user_id: string; offers_enabled: boolean }
        Insert: { user_id: string; offers_enabled?: boolean }
        Update: Partial<Database['public']['Tables']['notification_settings']['Row']>
        Relationships: []
      }
      coupons: {
        Row: {
          id: string
          offer_id: string
          code: string
          valid_from: string | null
          valid_till: string | null
          active: boolean
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['coupons']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['coupons']['Insert']>
        Relationships: [
          {
            foreignKeyName: 'coupons_offer_id_fkey'
            columns: ['offer_id']
            isOneToOne: false
            referencedRelation: 'offers'
            referencedColumns: ['id']
          },
        ]
      }
      user_coupons: {
        Row: {
          id: string
          user_id: string
          coupon_id: string
          offer_id: string
          used_at: string
          status: 'issued' | 'verified' | 'expired'
          voucher_code: string | null
          bill_amount: number | null
          saving_amount: number | null
          verified_at: string | null
          verified_by: string | null
          /** Terms saved when the voucher was claimed (portal hardening part 1). */
          discount_percent: number | null
          minimum_bill: number | null
          maximum_saving: number | null
          expires_at: string | null
          /** Discounts part 4: the restaurant, and the review that unlocked the coupon. */
          restaurant_id: string | null
          review_id: string | null
        }
        Insert: Pick<Database['public']['Tables']['user_coupons']['Row'], 'user_id' | 'coupon_id' | 'offer_id'> & {
          restaurant_id?: string | null
          review_id?: string | null
          discount_percent?: number | null
          minimum_bill?: number | null
          maximum_saving?: number | null
          expires_at?: string | null
          status?: 'issued' | 'verified' | 'expired'
          voucher_code?: string | null
          bill_amount?: number | null
          saving_amount?: number | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: Partial<Pick<Database['public']['Tables']['user_coupons']['Row'], 'status' | 'voucher_code' | 'bill_amount' | 'saving_amount' | 'verified_at' | 'verified_by'>>
        Relationships: [
          {
            foreignKeyName: 'user_coupons_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'user_coupons_coupon_id_fkey'
            columns: ['coupon_id']
            isOneToOne: false
            referencedRelation: 'coupons'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'user_coupons_offer_id_fkey'
            columns: ['offer_id']
            isOneToOne: false
            referencedRelation: 'offers'
            referencedColumns: ['id']
          },
        ]
      }
      restaurant_users: {
        Row: {
          id: string
          profile_id: string
          restaurant_id: string
          status: 'active' | 'suspended'
          created_at: string
          updated_at: string
        }
        Insert: Pick<Database['public']['Tables']['restaurant_users']['Row'], 'profile_id' | 'restaurant_id'> & Partial<Pick<Database['public']['Tables']['restaurant_users']['Row'], 'id' | 'status' | 'created_at' | 'updated_at'>>
        Update: Partial<Pick<Database['public']['Tables']['restaurant_users']['Row'], 'status' | 'restaurant_id' | 'updated_at'>>
        Relationships: []
      }
      menu_items: {
        Row: {
          id: string
          restaurant_id: string
          name: string
          description: string | null
          price: number
          category: string | null
          photo_url: string | null
          available: boolean
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['menu_items']['Row'], 'id' | 'created_at' | 'updated_at'> & Partial<Pick<Database['public']['Tables']['menu_items']['Row'], 'id' | 'created_at' | 'updated_at'>>
        Update: Partial<Omit<Database['public']['Tables']['menu_items']['Row'], 'id' | 'created_at'>>
        Relationships: []
      }
      /** Legacy claim table (6 rows); new claims are in user_coupons. Read only. */
      claimed_vouchers: {
        Row: {
          id: string
          user_id: string
          offer_id: string
          coupon_id: string | null
          voucher_code: string | null
          claimed_at: string | null
          used_at: string | null
          created_at: string
          updated_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      /** Discount rules the ESR admin sets (discounts part 4). One row, id = true. */
      esr_settings: {
        Row: {
          id: boolean
          default_min_percent: number
          default_max_percent: number
          default_coupon_minutes: number
          claim_cooldown_hours: number
          daily_promo_push: boolean
          last_promo_push_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: never
        Update: Partial<Omit<Database['public']['Tables']['esr_settings']['Row'], 'id'>>
        Relationships: []
      }
      /** Bell notifications, written only by database triggers (portal hardening part 1). */
      notifications: {
        Row: {
          id: string
          user_id: string
          type: NotificationType
          title: string
          body: string | null
          href: string | null
          restaurant_id: string | null
          read_at: string | null
          created_at: string
        }
        Insert: never
        Update: { read_at?: string | null }
        Relationships: []
      }
      restaurant_images: {
        Row: {
          id: string
          restaurant_id: string
          image_url: string
          storage_path: string | null
          cover: boolean
          sort_order: number
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['restaurant_images']['Row'], 'id' | 'created_at'> & Partial<Pick<Database['public']['Tables']['restaurant_images']['Row'], 'id' | 'created_at'>>
        Update: Partial<Omit<Database['public']['Tables']['restaurant_images']['Row'], 'id' | 'created_at'>>
        Relationships: [
          {
            foreignKeyName: 'restaurant_images_restaurant_id_fkey'
            columns: ['restaurant_id']
            isOneToOne: false
            referencedRelation: 'restaurants'
            referencedColumns: ['id']
          },
        ]
      }
      review_responses: {
        Row: {
          id: string
          review_id: string
          restaurant_id: string
          responder_id: string | null
          response: string
          created_at: string
          updated_at: string
        }
        Insert: Pick<Database['public']['Tables']['review_responses']['Row'], 'review_id' | 'restaurant_id' | 'response'> & Partial<Pick<Database['public']['Tables']['review_responses']['Row'], 'id' | 'responder_id' | 'created_at' | 'updated_at'>>
        Update: Partial<Pick<Database['public']['Tables']['review_responses']['Row'], 'response' | 'updated_at' | 'responder_id'>>
        Relationships: [
          {
            foreignKeyName: 'review_responses_review_id_fkey'
            columns: ['review_id']
            isOneToOne: true
            referencedRelation: 'reviews'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_responses_restaurant_id_fkey'
            columns: ['restaurant_id']
            isOneToOne: false
            referencedRelation: 'restaurants'
            referencedColumns: ['id']
          },
        ]
      }
      user_offers: {
        Row: { id: string; user_id: string; offer_id: string; created_at: string }
        Insert: { user_id: string; offer_id: string }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'user_offers_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'user_offers_offer_id_fkey'
            columns: ['offer_id']
            isOneToOne: false
            referencedRelation: 'offers'
            referencedColumns: ['id']
          },
        ]
      }
      reviews: {
        Row: {
          id: string
          user_id: string | null
          restaurant_id: string
          offer_id: string | null
          comment: string | null
          rating_taste: number | null
          rating_ambiance: number | null
          rating_quality: number | null
          rating_money_value: number | null
          rating_overall: number | null
          tags: string[]
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['reviews']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Database['public']['Tables']['reviews']['Row']>
        Relationships: [
          {
            foreignKeyName: 'reviews_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reviews_restaurant_id_fkey'
            columns: ['restaurant_id']
            isOneToOne: false
            referencedRelation: 'restaurants'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reviews_offer_id_fkey'
            columns: ['offer_id']
            isOneToOne: false
            referencedRelation: 'offers'
            referencedColumns: ['id']
          },
        ]
      }
      review_images: {
        Row: { id: string; review_id: string; image_url: string; created_at: string }
        Insert: { review_id: string; image_url: string }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'review_images_review_id_fkey'
            columns: ['review_id']
            isOneToOne: false
            referencedRelation: 'reviews'
            referencedColumns: ['id']
          },
        ]
      }
      review_likes: {
        Row: { user_id: string; review_id: string; created_at: string }
        Insert: { user_id: string; review_id: string }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'review_likes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_likes_review_id_fkey'
            columns: ['review_id']
            isOneToOne: false
            referencedRelation: 'reviews'
            referencedColumns: ['id']
          },
        ]
      }
      review_comments: {
        Row: {
          id: string
          review_id: string
          user_id: string
          body: string
          created_at: string
        }
        Insert: { review_id: string; user_id: string; body: string; id?: string; created_at?: string }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'review_comments_review_id_fkey'
            columns: ['review_id']
            isOneToOne: false
            referencedRelation: 'reviews'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'review_comments_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      feed_stories: {
        Row: {
          id: string
          user_id: string
          media_url: string | null
          media_type: 'image' | 'video' | 'embed'
          caption: string | null
          source: 'esr' | 'instagram' | 'facebook'
          external_url: string | null
          embed_url: string | null
          restaurant_id: string | null
          expires_at: string
          created_at: string
        }
        Insert: {
          user_id: string
          media_type: 'image' | 'video' | 'embed'
          id?: string
          media_url?: string | null
          caption?: string | null
          source?: 'esr' | 'instagram' | 'facebook'
          external_url?: string | null
          embed_url?: string | null
          restaurant_id?: string | null
          expires_at?: string
          created_at?: string
        }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'feed_stories_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'feed_stories_restaurant_id_fkey'
            columns: ['restaurant_id']
            isOneToOne: false
            referencedRelation: 'restaurants'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_customer_account: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      apply_coupon: {
        Args: { p_user_id: string; p_coupon_code: string; p_offer_id: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// Convenience types
export type Profile = Database['public']['Tables']['profiles']['Row']
export type Category = Database['public']['Tables']['categories']['Row']
export type Restaurant = Database['public']['Tables']['restaurants']['Row']
export type Offer = Database['public']['Tables']['offers']['Row']
export type Coupon = Database['public']['Tables']['coupons']['Row']
export type UserCoupon = Database['public']['Tables']['user_coupons']['Row']
export type UserOffer = Database['public']['Tables']['user_offers']['Row']
export type Review = Database['public']['Tables']['reviews']['Row']
export type ReviewImage = Database['public']['Tables']['review_images']['Row']
export type ReviewComment = Database['public']['Tables']['review_comments']['Row']
export type FeedStoryRow = Database['public']['Tables']['feed_stories']['Row']

export type OfferWithRestaurant = Offer & {
  restaurants: Restaurant & { categories: Category | null }
  reviews: Review[]
  user_coupons: UserCoupon[]
}

export type ReviewWithUser = Review & {
  profiles: Pick<Profile, 'full_name' | 'image_url'> | null
  review_images: ReviewImage[]
}

export type NotificationType =
  | 'claim_created'
  | 'claim_verified'
  | 'review_created'
  | 'review_reply'
  | 'offer_submitted'
  | 'offer_approved'
  | 'offer_rejected'
  | 'offer_new'
