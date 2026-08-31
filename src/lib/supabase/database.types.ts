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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      _prisma_migrations: {
        Row: {
          applied_steps_count: number
          checksum: string
          finished_at: string | null
          id: string
          logs: string | null
          migration_name: string
          rolled_back_at: string | null
          started_at: string
        }
        Insert: {
          applied_steps_count?: number
          checksum: string
          finished_at?: string | null
          id: string
          logs?: string | null
          migration_name: string
          rolled_back_at?: string | null
          started_at?: string
        }
        Update: {
          applied_steps_count?: number
          checksum?: string
          finished_at?: string | null
          id?: string
          logs?: string | null
          migration_name?: string
          rolled_back_at?: string | null
          started_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          error_message: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          resource_id: string | null
          resource_type: string
          success: boolean
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          resource_id?: string | null
          resource_type: string
          success?: boolean
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          resource_id?: string | null
          resource_type?: string
          success?: boolean
        }
        Relationships: []
      }
      custom_urls: {
        Row: {
          id: string
          label: string
          product_id: string
          url: string
        }
        Insert: {
          id: string
          label: string
          product_id: string
          url: string
        }
        Update: {
          id?: string
          label?: string
          product_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_urls_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          created_at: string
          date: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          date: string
          id: string
          name: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          role: Database["public"]["Enums"]["Role"]
          sent_by_id: string
          status: Database["public"]["Enums"]["InvitationStatus"]
          token: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id: string
          role: Database["public"]["Enums"]["Role"]
          sent_by_id: string
          status?: Database["public"]["Enums"]["InvitationStatus"]
          token: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          role?: Database["public"]["Enums"]["Role"]
          sent_by_id?: string
          status?: Database["public"]["Enums"]["InvitationStatus"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_sent_by_id_fkey"
            columns: ["sent_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_group_members: {
        Row: {
          created_at: string
          email: string | null
          group_id: string
          id: string
          name: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          group_id: string
          id?: string
          name?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          group_id?: string
          id?: string
          name?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mail_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "mail_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_groups: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      mail_log: {
        Row: {
          created_at: string
          error: string | null
          event: string
          id: string
          product_id: string | null
          product_name: string | null
          recipients: Json
          stage_name: string | null
          status: string
          triggered_by_id: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          event: string
          id?: string
          product_id?: string | null
          product_name?: string | null
          recipients?: Json
          stage_name?: string | null
          status: string
          triggered_by_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          event?: string
          id?: string
          product_id?: string | null
          product_name?: string | null
          recipients?: Json
          stage_name?: string | null
          status?: string
          triggered_by_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mail_log_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_log_triggered_by_id_fkey"
            columns: ["triggered_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_rules: {
        Row: {
          created_at: string
          enabled: boolean
          event: string
          group_id: string
          id: string
          product_type_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          event: string
          group_id: string
          id?: string
          product_type_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          event?: string
          group_id?: string
          id?: string
          product_type_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_rules_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "mail_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_rules_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          created_at: string
          end_date: string
          id: string
          name: string
          product_id: string
          start_date: string
          status: Database["public"]["Enums"]["MilestoneStatus"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          end_date: string
          id: string
          name: string
          product_id: string
          start_date: string
          status?: Database["public"]["Enums"]["MilestoneStatus"]
          updated_at: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          name?: string
          product_id?: string
          start_date?: string
          status?: Database["public"]["Enums"]["MilestoneStatus"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      operators: {
        Row: {
          created_at: string
          created_by_id: string | null
          id: string
          name: string
          normalized_name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by_id?: string | null
          id: string
          name: string
          normalized_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_id?: string | null
          id?: string
          name?: string
          normalized_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operators_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      product_history: {
        Row: {
          change_type: Database["public"]["Enums"]["ChangeType"]
          changed_at: string
          changed_by_id: string
          field_name: string | null
          id: string
          new_value: string | null
          old_value: string | null
          product_id: string
        }
        Insert: {
          change_type: Database["public"]["Enums"]["ChangeType"]
          changed_at?: string
          changed_by_id: string
          field_name?: string | null
          id: string
          new_value?: string | null
          old_value?: string | null
          product_id: string
        }
        Update: {
          change_type?: Database["public"]["Enums"]["ChangeType"]
          changed_at?: string
          changed_by_id?: string
          field_name?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_history_changed_by_id_fkey"
            columns: ["changed_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_names: {
        Row: {
          created_at: string
          created_by_id: string | null
          description: string | null
          id: string
          name: string
          normalized_name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by_id?: string | null
          description?: string | null
          id: string
          name: string
          normalized_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_id?: string | null
          description?: string | null
          id?: string
          name?: string
          normalized_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_names_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      product_stages: {
        Row: {
          completed: boolean
          completed_at: string | null
          completed_by_id: string | null
          created_at: string
          id: string
          name: string
          product_id: string
          responsible_id: string | null
          responsible_name: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          completed?: boolean
          completed_at?: string | null
          completed_by_id?: string | null
          created_at?: string
          id?: string
          name: string
          product_id: string
          responsible_id?: string | null
          responsible_name?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          completed?: boolean
          completed_at?: string | null
          completed_by_id?: string | null
          created_at?: string
          id?: string
          name?: string
          product_id?: string
          responsible_id?: string | null
          responsible_name?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_stages_completed_by_id_fkey"
            columns: ["completed_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_stages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_stages_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      product_types: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          updated_at: string
          url_fields: Json
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          updated_at?: string
          url_fields?: Json
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          updated_at?: string
          url_fields?: Json
        }
        Relationships: []
      }
      products: {
        Row: {
          card_color: string
          chatbot_url: string | null
          client: string | null
          comments: string | null
          country: string
          created_at: string
          created_by_id: string
          end_date: string
          id: string
          language: string
          name: string
          operator: string
          product_type_id: string | null
          productive_url: string | null
          start_date: string
          status: Database["public"]["Enums"]["Status"]
          updated_at: string
          updated_by_id: string | null
          vercel_demo_url: string | null
          wp_content_prod_url: string | null
          wp_content_test_url: string | null
        }
        Insert: {
          card_color?: string
          chatbot_url?: string | null
          client?: string | null
          comments?: string | null
          country: string
          created_at?: string
          created_by_id: string
          end_date: string
          id: string
          language: string
          name: string
          operator: string
          product_type_id?: string | null
          productive_url?: string | null
          start_date: string
          status?: Database["public"]["Enums"]["Status"]
          updated_at: string
          updated_by_id?: string | null
          vercel_demo_url?: string | null
          wp_content_prod_url?: string | null
          wp_content_test_url?: string | null
        }
        Update: {
          card_color?: string
          chatbot_url?: string | null
          client?: string | null
          comments?: string | null
          country?: string
          created_at?: string
          created_by_id?: string
          end_date?: string
          id?: string
          language?: string
          name?: string
          operator?: string
          product_type_id?: string | null
          productive_url?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["Status"]
          updated_at?: string
          updated_by_id?: string | null
          vercel_demo_url?: string | null
          wp_content_prod_url?: string | null
          wp_content_test_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_updated_by_id_fkey"
            columns: ["updated_by_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_templates: {
        Row: {
          created_at: string
          id: string
          name: string
          product_type_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          product_type_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          product_type_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_templates_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          auth_user_id: string
          avatar_url: string | null
          created_at: string
          email: string
          first_name: string | null
          id: string
          last_name: string | null
          role: Database["public"]["Enums"]["Role"]
          updated_at: string
        }
        Insert: {
          auth_user_id: string
          avatar_url?: string | null
          created_at?: string
          email: string
          first_name?: string | null
          id: string
          last_name?: string | null
          role?: Database["public"]["Enums"]["Role"]
          updated_at: string
        }
        Update: {
          auth_user_id?: string
          avatar_url?: string | null
          created_at?: string
          email?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          role?: Database["public"]["Enums"]["Role"]
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_user_role: { Args: { user_auth_id: string }; Returns: string }
      is_admin: { Args: never; Returns: boolean }
      replace_product_children: {
        Args: {
          p_custom_urls?: Json
          p_milestones?: Json
          p_product_id: string
          p_stages?: Json
        }
        Returns: undefined
      }
    }
    Enums: {
      ChangeType: "CREATED" | "UPDATED" | "DELETED"
      InvitationStatus: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED"
      MilestoneStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED"
      Role: "ADMIN" | "USER" | "GUEST" | "BLOCKED"
      Status: "PLANNED" | "IN_PROGRESS" | "DEMO_OK" | "LIVE"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      ChangeType: ["CREATED", "UPDATED", "DELETED"],
      InvitationStatus: ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"],
      MilestoneStatus: ["PENDING", "IN_PROGRESS", "COMPLETED"],
      Role: ["ADMIN", "USER", "GUEST", "BLOCKED"],
      Status: ["PLANNED", "IN_PROGRESS", "DEMO_OK", "LIVE"],
    },
  },
} as const
