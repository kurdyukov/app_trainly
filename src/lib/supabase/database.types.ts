export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      availability_rules: {
        Row: {
          created_at: string;
          end_time: string;
          id: string;
          start_time: string;
          trainer_id: string;
          updated_at: string;
          valid_from: string | null;
          valid_to: string | null;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          end_time: string;
          id?: string;
          start_time: string;
          trainer_id: string;
          updated_at?: string;
          valid_from?: string | null;
          valid_to?: string | null;
          weekday: number;
        };
        Update: {
          created_at?: string;
          end_time?: string;
          id?: string;
          start_time?: string;
          trainer_id?: string;
          updated_at?: string;
          valid_from?: string | null;
          valid_to?: string | null;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "availability_rules_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
      blocked_periods: {
        Row: {
          created_at: string;
          ends_at: string;
          id: string;
          period: unknown;
          reason: string | null;
          starts_at: string;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_at: string;
          id?: string;
          period?: never;
          reason?: string | null;
          starts_at: string;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string;
          id?: string;
          period?: never;
          reason?: string | null;
          starts_at?: string;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blocked_periods_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
      booking_requests: {
        Row: {
          client_id: string;
          client_note: string | null;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          expires_at: string;
          id: string;
          kind: Database["public"]["Enums"]["booking_request_kind"];
          original_ends_at: string | null;
          original_starts_at: string | null;
          requested_ends_at: string;
          requested_range: unknown;
          requested_starts_at: string;
          resulting_session_id: string | null;
          session_id: string | null;
          status: Database["public"]["Enums"]["booking_request_status"];
          trainer_id: string;
          trainer_note: string | null;
          training_type_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          client_note?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          expires_at: string;
          id?: string;
          kind: Database["public"]["Enums"]["booking_request_kind"];
          original_ends_at?: string | null;
          original_starts_at?: string | null;
          requested_ends_at: string;
          requested_range?: never;
          requested_starts_at: string;
          resulting_session_id?: string | null;
          session_id?: string | null;
          status?: Database["public"]["Enums"]["booking_request_status"];
          trainer_id: string;
          trainer_note?: string | null;
          training_type_id?: string | null;
          updated_at?: string;
        };
        Update: {
          client_id?: string;
          client_note?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          expires_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["booking_request_kind"];
          original_ends_at?: string | null;
          original_starts_at?: string | null;
          requested_ends_at?: string;
          requested_range?: never;
          requested_starts_at?: string;
          resulting_session_id?: string | null;
          session_id?: string | null;
          status?: Database["public"]["Enums"]["booking_request_status"];
          trainer_id?: string;
          trainer_note?: string | null;
          training_type_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "booking_requests_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "booking_requests_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_requests_trainer_id_resulting_session_id_fkey";
            columns: ["trainer_id", "resulting_session_id"];
            isOneToOne: false;
            referencedRelation: "training_sessions";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "booking_requests_trainer_id_session_id_fkey";
            columns: ["trainer_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "training_sessions";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "booking_requests_trainer_id_training_type_id_fkey";
            columns: ["trainer_id", "training_type_id"];
            isOneToOne: false;
            referencedRelation: "training_types";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
      client_notes: {
        Row: {
          body: string;
          client_id: string;
          created_at: string;
          id: string;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          client_id: string;
          created_at?: string;
          id?: string;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          client_id?: string;
          created_at?: string;
          id?: string;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_notes_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
      clients: {
        Row: {
          created_at: string;
          deactivated_at: string | null;
          email: string | null;
          full_name: string;
          id: string;
          invite_expires_at: string | null;
          invite_token_hash: string | null;
          joined_at: string | null;
          phone: string | null;
          preferred_locale: Database["public"]["Enums"]["app_locale"] | null;
          status: Database["public"]["Enums"]["client_status"];
          trainer_id: string;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          full_name: string;
          id?: string;
          invite_expires_at?: string | null;
          invite_token_hash?: string | null;
          joined_at?: string | null;
          phone?: string | null;
          preferred_locale?: Database["public"]["Enums"]["app_locale"] | null;
          status?: Database["public"]["Enums"]["client_status"];
          trainer_id: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          full_name?: string;
          id?: string;
          invite_expires_at?: string | null;
          invite_token_hash?: string | null;
          joined_at?: string | null;
          phone?: string | null;
          preferred_locale?: Database["public"]["Enums"]["app_locale"] | null;
          status?: Database["public"]["Enums"]["client_status"];
          trainer_id?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clients_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string | null;
          locale: Database["public"]["Enums"]["app_locale"];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name?: string | null;
          locale?: Database["public"]["Enums"]["app_locale"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          full_name?: string | null;
          locale?: Database["public"]["Enums"]["app_locale"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      trainers: {
        Row: {
          booking_mode: Database["public"]["Enums"]["booking_mode"];
          buffer_minutes: number;
          business_name: string | null;
          created_at: string;
          currency: string;
          default_locale: Database["public"]["Enums"]["app_locale"];
          default_session_minutes: number;
          display_name: string;
          id: string;
          max_booking_horizon_days: number;
          min_booking_notice_minutes: number;
          phone: string | null;
          request_hold_hours: number;
          slot_interval_minutes: number;
          timezone: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          booking_mode?: Database["public"]["Enums"]["booking_mode"];
          buffer_minutes?: number;
          business_name?: string | null;
          created_at?: string;
          currency?: string;
          default_locale?: Database["public"]["Enums"]["app_locale"];
          default_session_minutes?: number;
          display_name: string;
          id?: string;
          max_booking_horizon_days?: number;
          min_booking_notice_minutes?: number;
          phone?: string | null;
          request_hold_hours?: number;
          slot_interval_minutes?: number;
          timezone?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          booking_mode?: Database["public"]["Enums"]["booking_mode"];
          buffer_minutes?: number;
          business_name?: string | null;
          created_at?: string;
          currency?: string;
          default_locale?: Database["public"]["Enums"]["app_locale"];
          default_session_minutes?: number;
          display_name?: string;
          id?: string;
          max_booking_horizon_days?: number;
          min_booking_notice_minutes?: number;
          phone?: string | null;
          request_hold_hours?: number;
          slot_interval_minutes?: number;
          timezone?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      training_sessions: {
        Row: {
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: Database["public"]["Enums"]["cancelled_by"] | null;
          client_id: string;
          created_at: string;
          ends_at: string;
          id: string;
          location: string | null;
          notes: string | null;
          origin: Database["public"]["Enums"]["session_origin"];
          starts_at: string;
          status: Database["public"]["Enums"]["session_status"];
          time_range: unknown;
          trainer_id: string;
          training_type_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: Database["public"]["Enums"]["cancelled_by"] | null;
          client_id: string;
          created_at?: string;
          ends_at: string;
          id?: string;
          location?: string | null;
          notes?: string | null;
          origin?: Database["public"]["Enums"]["session_origin"];
          starts_at: string;
          status?: Database["public"]["Enums"]["session_status"];
          time_range?: never;
          trainer_id: string;
          training_type_id?: string | null;
          updated_at?: string;
        };
        Update: {
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: Database["public"]["Enums"]["cancelled_by"] | null;
          client_id?: string;
          created_at?: string;
          ends_at?: string;
          id?: string;
          location?: string | null;
          notes?: string | null;
          origin?: Database["public"]["Enums"]["session_origin"];
          starts_at?: string;
          status?: Database["public"]["Enums"]["session_status"];
          time_range?: never;
          trainer_id?: string;
          training_type_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "training_sessions_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "training_sessions_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "training_sessions_trainer_id_training_type_id_fkey";
            columns: ["trainer_id", "training_type_id"];
            isOneToOne: false;
            referencedRelation: "training_types";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
      training_types: {
        Row: {
          color: string | null;
          created_at: string;
          duration_minutes: number;
          id: string;
          is_active: boolean;
          name: string;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          color?: string | null;
          created_at?: string;
          duration_minutes: number;
          id?: string;
          is_active?: boolean;
          name: string;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          color?: string | null;
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          is_active?: boolean;
          name?: string;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "training_types_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_client_invite: { Args: { p_token: string }; Returns: string };
      approve_booking_request: { Args: { p_note?: string; p_request_id: string }; Returns: string };
      create_client_invite: {
        Args: { p_client_id: string; p_valid_days?: number };
        Returns: string;
      };
      expire_my_stale_requests: { Args: Record<PropertyKey, never>; Returns: undefined };
      get_available_slots: {
        Args: {
          p_from: string;
          p_reschedule_session?: string;
          p_to: string;
          p_trainer_id: string;
          p_training_type_id?: string;
        };
        Returns: {
          ends_at: string;
          starts_at: string;
        }[];
      };
      reject_booking_request: {
        Args: { p_note?: string; p_request_id: string };
        Returns: undefined;
      };
      request_booking: {
        Args: {
          p_note?: string;
          p_starts_at: string;
          p_trainer_id: string;
          p_training_type_id?: string;
        };
        Returns: Json;
      };
      request_session_change: {
        Args: { p_new_starts_at: string; p_note?: string; p_session_id: string };
        Returns: string;
      };
      withdraw_booking_request: { Args: { p_request_id: string }; Returns: undefined };
    };
    Enums: {
      app_locale: "en" | "ru" | "cs";
      booking_mode: "automatic" | "manual";
      booking_request_kind: "new" | "change";
      booking_request_status: "pending" | "approved" | "rejected" | "expired" | "withdrawn";
      cancelled_by: "trainer" | "client";
      client_status: "active" | "inactive";
      session_origin: "trainer" | "client_auto_booking" | "request_approval";
      session_status: "confirmed" | "completed" | "cancelled" | "no_show";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_locale: ["en", "ru", "cs"],
      booking_mode: ["automatic", "manual"],
      booking_request_kind: ["new", "change"],
      booking_request_status: ["pending", "approved", "rejected", "expired", "withdrawn"],
      cancelled_by: ["trainer", "client"],
      client_status: ["active", "inactive"],
      session_origin: ["trainer", "client_auto_booking", "request_approval"],
      session_status: ["confirmed", "completed", "cancelled", "no_show"],
    },
  },
} as const;
