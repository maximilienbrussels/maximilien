export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      animals: {
        Row: {
          arrived_on: string | null
          created_at: string
          description: string | null
          gallery_urls: string[]
          id: number
          image_url: string | null
          name: string
          organisation_id: number
          qr_hash: string
          species: string
        }
        ComputedFields: never
        Insert: {
          arrived_on?: string | null
          created_at?: string
          description?: string | null
          gallery_urls?: string[]
          id?: number
          image_url?: string | null
          name: string
          organisation_id: number
          qr_hash: string
          species: string
        }
        Update: {
          arrived_on?: string | null
          created_at?: string
          description?: string | null
          gallery_urls?: string[]
          id?: number
          image_url?: string | null
          name?: string
          organisation_id?: number
          qr_hash?: string
          species?: string
        }
        Relationships: [
          {
            foreignKeyName: "animals_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          enabled: boolean
          key: string
          label: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          key: string
          label?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          key?: string
          label?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      legacy_user_mappings: {
        Row: {
          created_at: string
          email: string
          legacy_user_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          legacy_user_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          legacy_user_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legacy_user_mappings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_hours: {
        Row: {
          audience_type: string
          close_time: string
          created_at: string
          day_of_week: number
          id: number
          open_time: string
          organisation_id: number
        }
        ComputedFields: never
        Insert: {
          audience_type?: string
          close_time: string
          created_at?: string
          day_of_week: number
          id?: number
          open_time: string
          organisation_id: number
        }
        Update: {
          audience_type?: string
          close_time?: string
          created_at?: string
          day_of_week?: number
          id?: number
          open_time?: string
          organisation_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "operational_hours_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisations: {
        Row: {
          bic: string | null
          city: string
          country: string | null
          created_at: string
          email: string
          house_number: string
          iban: string | null
          id: number
          lat: number | null
          lon: number | null
          name: string
          postal_code: string
          slug: string | null
          street: string
          vision: string | null
        }
        ComputedFields: never
        Insert: {
          bic?: string | null
          city?: string
          country?: string | null
          created_at?: string
          email?: string
          house_number?: string
          iban?: string | null
          id?: number
          lat?: number | null
          lon?: number | null
          name: string
          postal_code?: string
          slug?: string | null
          street?: string
          vision?: string | null
        }
        Update: {
          bic?: string | null
          city?: string
          country?: string | null
          created_at?: string
          email?: string
          house_number?: string
          iban?: string | null
          id?: number
          lat?: number | null
          lon?: number | null
          name?: string
          postal_code?: string
          slug?: string | null
          street?: string
          vision?: string | null
        }
        Relationships: []
      }
      page_content_blocks: {
        Row: {
          active: boolean
          created_at: string
          id: string
          image_url: string | null
          page_key: string
          price: number | null
          price_label_en: string
          price_label_fr: string
          price_label_nl: string
          sort_order: number
          text_en: string
          text_fr: string
          text_nl: string
          title_en: string
          title_fr: string
          title_nl: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          image_url?: string | null
          page_key: string
          price?: number | null
          price_label_en?: string
          price_label_fr?: string
          price_label_nl?: string
          sort_order?: number
          text_en?: string
          text_fr?: string
          text_nl?: string
          title_en?: string
          title_fr?: string
          title_nl?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          image_url?: string | null
          page_key?: string
          price?: number | null
          price_label_en?: string
          price_label_fr?: string
          price_label_nl?: string
          sort_order?: number
          text_en?: string
          text_fr?: string
          text_nl?: string
          title_en?: string
          title_fr?: string
          title_nl?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "page_content_blocks_page_key_fkey"
            columns: ["page_key"]
            isOneToOne: false
            referencedRelation: "page_content_pages"
            referencedColumns: ["page_key"]
          },
        ]
      }
      page_content_pages: {
        Row: {
          gallery_urls: string[]
          hero_image_url: string | null
          hero_text_en: string
          hero_text_fr: string
          hero_text_nl: string
          hero_title_en: string
          hero_title_fr: string
          hero_title_nl: string
          page_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          gallery_urls?: string[]
          hero_image_url?: string | null
          hero_text_en?: string
          hero_text_fr?: string
          hero_text_nl?: string
          hero_title_en?: string
          hero_title_fr?: string
          hero_title_nl?: string
          page_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          gallery_urls?: string[]
          hero_image_url?: string | null
          hero_text_en?: string
          hero_text_fr?: string
          hero_text_nl?: string
          hero_title_en?: string
          hero_title_fr?: string
          hero_title_nl?: string
          page_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      portal_admins: {
        Row: {
          active: boolean
          created_at: string
          email: string
          role: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          email: string
          role?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
          role?: string
        }
        Relationships: []
      }
      product_images: {
        Row: {
          alt: string | null
          created_at: string
          id: number
          is_hover: boolean
          is_primary: boolean
          media_id: string | null
          position: number
          product_id: number
          url: string | null
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          created_at?: string
          id?: number
          is_hover?: boolean
          is_primary?: boolean
          media_id?: string | null
          position?: number
          product_id: number
          url?: string | null
        }
        Update: {
          alt?: string | null
          created_at?: string
          id?: number
          is_hover?: boolean
          is_primary?: boolean
          media_id?: string | null
          position?: number
          product_id?: number
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          availability: string
          c2c_eligible: boolean
          c2c_refund_value_cents: number
          created_at: string
          deleted_at: string | null
          desc_en: string | null
          desc_fr: string | null
          desc_nl: string | null
          description: string | null
          id: number
          image_url: string | null
          is_catalog: boolean
          is_packaging_free: boolean
          organisation_id: number
          price_cents: number
          required_level: number | null
          stock_quantity: number
          title: string
          title_en: string | null
          title_fr: string | null
          title_nl: string | null
        }
        ComputedFields: never
        Insert: {
          availability?: string
          c2c_eligible?: boolean
          c2c_refund_value_cents?: number
          created_at?: string
          deleted_at?: string | null
          desc_en?: string | null
          desc_fr?: string | null
          desc_nl?: string | null
          description?: string | null
          id?: number
          image_url?: string | null
          is_catalog?: boolean
          is_packaging_free?: boolean
          organisation_id: number
          price_cents: number
          required_level?: number | null
          stock_quantity?: number
          title: string
          title_en?: string | null
          title_fr?: string | null
          title_nl?: string | null
        }
        Update: {
          availability?: string
          c2c_eligible?: boolean
          c2c_refund_value_cents?: number
          created_at?: string
          deleted_at?: string | null
          desc_en?: string | null
          desc_fr?: string | null
          desc_nl?: string | null
          description?: string | null
          id?: number
          image_url?: string | null
          is_catalog?: boolean
          is_packaging_free?: boolean
          organisation_id?: number
          price_cents?: number
          required_level?: number | null
          stock_quantity?: number
          title?: string
          title_en?: string | null
          title_fr?: string | null
          title_nl?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          avatar_url: string | null
          created_at: string
          email: string | null
          first_name: string | null
          full_name: string | null
          hoefjes_balance: number
          id: string
          last_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          full_name?: string | null
          hoefjes_balance?: number
          id: string
          last_name?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          full_name?: string | null
          hoefjes_balance?: number
          id?: string
          last_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          allowed: boolean
          permission: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          permission: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          permission?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      site_announcements: {
        Row: {
          active: boolean
          created_at: string
          ends_at: string | null
          id: string
          link_label_en: string | null
          link_label_fr: string | null
          link_label_nl: string | null
          link_url: string | null
          message_en: string
          message_fr: string
          message_nl: string
          starts_at: string | null
          tone: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          ends_at?: string | null
          id?: string
          link_label_en?: string | null
          link_label_fr?: string | null
          link_label_nl?: string | null
          link_url?: string | null
          message_en?: string
          message_fr?: string
          message_nl?: string
          starts_at?: string | null
          tone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          ends_at?: string | null
          id?: string
          link_label_en?: string | null
          link_label_fr?: string | null
          link_label_nl?: string | null
          link_url?: string | null
          message_en?: string
          message_fr?: string
          message_nl?: string
          starts_at?: string | null
          tone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      site_pages: {
        Row: {
          key: string
          notice_en: string | null
          notice_fr: string | null
          notice_nl: string | null
          status: string
          updated_at: string
          updated_by: string | null
          visible_from: string | null
          visible_to: string | null
        }
        ComputedFields: never
        Insert: {
          key: string
          notice_en?: string | null
          notice_fr?: string | null
          notice_nl?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          visible_from?: string | null
          visible_to?: string | null
        }
        Update: {
          key?: string
          notice_en?: string | null
          notice_fr?: string | null
          notice_nl?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          visible_from?: string | null
          visible_to?: string | null
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
          value_fr: string
          value_nl: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
          value_fr?: string
          value_nl?: string
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
          value_fr?: string
          value_nl?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      verified_caller_email: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
    }
    Enums: {
      app_role: "super_admin" | "admin" | "staff" | "team" | "owner"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "staff", "team", "owner"],
    },
  },
} as const
