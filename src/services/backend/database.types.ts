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
      boards: {
        Row: {
          client_id: string
          client_updated_at: string
          created_at: string
          deleted_at: string | null
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          client_id?: string
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      feed_events: {
        Row: {
          card_id: string
          card_type: string | null
          client_updated_at: string
          created_at: string
          deleted_at: string | null
          event: string
          goal_ref: string | null
          id: string
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          card_type?: string | null
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          event: string
          goal_ref?: string | null
          id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          card_id?: string
          card_type?: string | null
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          event?: string
          goal_ref?: string | null
          id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          board_id: string
          client_id: string
          client_updated_at: string
          created_at: string
          custom_text: string | null
          deleted_at: string | null
          id: string
          meta: NonNullable<Json>
          position: number
          source: string
          taxonomy_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          board_id: string
          client_id: string
          client_updated_at?: string
          created_at?: string
          custom_text?: string | null
          deleted_at?: string | null
          id?: string
          meta?: NonNullable<Json>
          position?: number
          source?: string
          taxonomy_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          board_id?: string
          client_id?: string
          client_updated_at?: string
          created_at?: string
          custom_text?: string | null
          deleted_at?: string | null
          id?: string
          meta?: NonNullable<Json>
          position?: number
          source?: string
          taxonomy_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      pins: {
        Row: {
          author: string | null
          board_id: string
          body: string | null
          client_id: string
          client_updated_at: string
          created_at: string
          deleted_at: string | null
          description: string | null
          duration_ms: number | null
          goal_client_ids: string[]
          id: string
          kind: string
          labels: string[]
          meta: NonNullable<Json>
          position: number
          provider: string | null
          thumbnail_url: string | null
          title: string | null
          transcript: string | null
          unfurl: Json | null
          updated_at: string
          url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          board_id: string
          body?: string | null
          client_id: string
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          duration_ms?: number | null
          goal_client_ids?: string[]
          id?: string
          kind: string
          labels?: string[]
          meta?: NonNullable<Json>
          position?: number
          provider?: string | null
          thumbnail_url?: string | null
          title?: string | null
          transcript?: string | null
          unfurl?: Json | null
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Update: {
          author?: string | null
          board_id?: string
          body?: string | null
          client_id?: string
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          duration_ms?: number | null
          goal_client_ids?: string[]
          id?: string
          kind?: string
          labels?: string[]
          meta?: NonNullable<Json>
          position?: number
          provider?: string | null
          thumbnail_url?: string | null
          title?: string | null
          transcript?: string | null
          unfurl?: Json | null
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pins_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_items: {
        Row: {
          client_id: string
          client_updated_at: string
          created_at: string
          deleted_at: string | null
          done: boolean
          goal_ref: string | null
          id: string
          position: number
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          done?: boolean
          goal_ref?: string | null
          id?: string
          position?: number
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          client_id?: string
          client_updated_at?: string
          created_at?: string
          deleted_at?: string | null
          done?: boolean
          goal_ref?: string | null
          id?: string
          position?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          age_range: string | null
          areas: string[]
          city: string
          client_updated_at: string
          created_at: string
          id: string
          languages: string[]
          locale: string
          name: string
          prefs: NonNullable<Json>
          progress: NonNullable<Json>
          region: string
          updated_at: string
          why: string | null
          win: string | null
        }
        ComputedFields: never
        Insert: {
          age_range?: string | null
          areas?: string[]
          city?: string
          client_updated_at?: string
          created_at?: string
          id: string
          languages?: string[]
          locale?: string
          name?: string
          prefs?: NonNullable<Json>
          progress?: NonNullable<Json>
          region?: string
          updated_at?: string
          why?: string | null
          win?: string | null
        }
        Update: {
          age_range?: string | null
          areas?: string[]
          city?: string
          client_updated_at?: string
          created_at?: string
          id?: string
          languages?: string[]
          locale?: string
          name?: string
          prefs?: NonNullable<Json>
          progress?: NonNullable<Json>
          region?: string
          updated_at?: string
          why?: string | null
          win?: string | null
        }
        Relationships: []
      }
      subscription_status: {
        Row: {
          created_at: string
          entitlement: string | null
          expired_at: string | null
          plan_id: string | null
          product_id: string | null
          renews_at: string | null
          revenuecat_app_user_id: string | null
          started_at: string | null
          status: string
          store: string | null
          trial_ends_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entitlement?: string | null
          expired_at?: string | null
          plan_id?: string | null
          product_id?: string | null
          renews_at?: string | null
          revenuecat_app_user_id?: string | null
          started_at?: string | null
          status?: string
          store?: string | null
          trial_ends_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          entitlement?: string | null
          expired_at?: string | null
          plan_id?: string | null
          product_id?: string | null
          renews_at?: string | null
          revenuecat_app_user_id?: string | null
          started_at?: string | null
          status?: string
          store?: string | null
          trial_ends_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
