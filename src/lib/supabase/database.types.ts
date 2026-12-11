export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      exercises: {
        Row: {
          archived: boolean;
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["exercise_kind"];
          muscle_group: Database["public"]["Enums"]["muscle_group"];
          name: string;
          name_cs: string | null;
          name_ru: string | null;
          trainer_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived?: boolean;
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["exercise_kind"];
          muscle_group?: Database["public"]["Enums"]["muscle_group"];
          name: string;
          name_cs?: string | null;
          name_ru?: string | null;
          trainer_id?: string | null;
          updated_at?: string;
        };
        Update: {
          archived?: boolean;
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["exercise_kind"];
          muscle_group?: Database["public"]["Enums"]["muscle_group"];
          name?: string;
          name_cs?: string | null;
          name_ru?: string | null;
          trainer_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      training_plans: {
        Row: {
          client_id: string | null;
          created_at: string;
          ended_on: string | null;
          goal: string | null;
          id: string;
          is_active: boolean;
          name: string;
          started_on: string;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          client_id?: string | null;
          created_at?: string;
          ended_on?: string | null;
          goal?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          started_on?: string;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          client_id?: string | null;
          created_at?: string;
          ended_on?: string | null;
          goal?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          started_on?: string;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "training_plans_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
      plan_workouts: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          plan_id: string;
          position: number;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          plan_id: string;
          position?: number;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          plan_id?: string;
          position?: number;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      plan_exercises: {
        Row: {
          created_at: string;
          exercise_id: string;
          id: string;
          note: string | null;
          position: number;
          target_reps: number | null;
          target_seconds: number | null;
          target_sets: number;
          target_weight: number | null;
          trainer_id: string;
          updated_at: string;
          workout_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          exercise_id: string;
          id?: string;
          note?: string | null;
          position?: number;
          target_reps?: number | null;
          target_seconds?: number | null;
          target_sets?: number;
          target_weight?: number | null;
          trainer_id: string;
          updated_at?: string;
          workout_id: string;
        };
        Update: {
          created_at?: string;
          exercise_id?: string;
          id?: string;
          note?: string | null;
          position?: number;
          target_reps?: number | null;
          target_seconds?: number | null;
          target_sets?: number;
          target_weight?: number | null;
          trainer_id?: string;
          updated_at?: string;
          workout_id?: string;
        };
        Relationships: [];
      };
      session_workouts: {
        Row: {
          client_id: string;
          created_at: string;
          id: string;
          name: string | null;
          plan_workout_id: string | null;
          session_id: string;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          id?: string;
          name?: string | null;
          plan_workout_id?: string | null;
          session_id: string;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          id?: string;
          name?: string | null;
          plan_workout_id?: string | null;
          session_id?: string;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      workout_entries: {
        Row: {
          created_at: string;
          exercise_id: string;
          id: string;
          note: string | null;
          position: number;
          session_workout_id: string;
          target_reps: number | null;
          target_seconds: number | null;
          target_sets: number | null;
          target_weight: number | null;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          exercise_id: string;
          id?: string;
          note?: string | null;
          position?: number;
          session_workout_id: string;
          target_reps?: number | null;
          target_seconds?: number | null;
          target_sets?: number | null;
          target_weight?: number | null;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          exercise_id?: string;
          id?: string;
          note?: string | null;
          position?: number;
          session_workout_id?: string;
          target_reps?: number | null;
          target_seconds?: number | null;
          target_sets?: number | null;
          target_weight?: number | null;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      workout_sets: {
        Row: {
          created_at: string;
          done: boolean;
          entry_id: string;
          id: string;
          reps: number | null;
          seconds: number | null;
          set_no: number;
          trainer_id: string;
          updated_at: string;
          weight_kg: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          done?: boolean;
          entry_id: string;
          id?: string;
          reps?: number | null;
          seconds?: number | null;
          set_no: number;
          trainer_id: string;
          updated_at?: string;
          weight_kg?: number | null;
        };
        Update: {
          created_at?: string;
          done?: boolean;
          entry_id?: string;
          id?: string;
          reps?: number | null;
          seconds?: number | null;
          set_no?: number;
          trainer_id?: string;
          updated_at?: string;
          weight_kg?: number | null;
        };
        Relationships: [];
      };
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
      client_notifications: {
        Row: {
          client_id: string;
          created_at: string;
          id: string;
          kind: "session_moved";
          new_ends_at: string;
          new_starts_at: string;
          old_ends_at: string;
          old_starts_at: string;
          read_at: string | null;
          series_id: string | null;
          session_id: string;
          trainer_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          id?: string;
          kind?: "session_moved";
          new_ends_at: string;
          new_starts_at: string;
          old_ends_at: string;
          old_starts_at: string;
          read_at?: string | null;
          series_id?: string | null;
          session_id: string;
          trainer_id: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          id?: string;
          kind?: "session_moved";
          new_ends_at?: string;
          new_starts_at?: string;
          old_ends_at?: string;
          old_starts_at?: string;
          read_at?: string | null;
          series_id?: string | null;
          session_id?: string;
          trainer_id?: string;
        };
        Relationships: [];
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
          birth_date: string | null;
          created_at: string;
          deactivated_at: string | null;
          email: string | null;
          emergency_contact: string | null;
          full_name: string;
          goals: string | null;
          health_notes: string | null;
          height_cm: number | null;
          id: string;
          invite_expires_at: string | null;
          invite_token_hash: string | null;
          joined_at: string | null;
          phone: string | null;
          preferred_locale: Database["public"]["Enums"]["app_locale"] | null;
          start_weight_kg: number | null;
          status: Database["public"]["Enums"]["client_status"];
          target_weight_kg: number | null;
          trainer_id: string;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          birth_date?: string | null;
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          emergency_contact?: string | null;
          full_name: string;
          goals?: string | null;
          health_notes?: string | null;
          height_cm?: number | null;
          id?: string;
          invite_expires_at?: string | null;
          invite_token_hash?: string | null;
          joined_at?: string | null;
          phone?: string | null;
          preferred_locale?: Database["public"]["Enums"]["app_locale"] | null;
          start_weight_kg?: number | null;
          status?: Database["public"]["Enums"]["client_status"];
          target_weight_kg?: number | null;
          trainer_id: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          birth_date?: string | null;
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          emergency_contact?: string | null;
          full_name?: string;
          goals?: string | null;
          health_notes?: string | null;
          height_cm?: number | null;
          id?: string;
          invite_expires_at?: string | null;
          invite_token_hash?: string | null;
          joined_at?: string | null;
          phone?: string | null;
          preferred_locale?: Database["public"]["Enums"]["app_locale"] | null;
          start_weight_kg?: number | null;
          status?: Database["public"]["Enums"]["client_status"];
          target_weight_kg?: number | null;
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
      calendar_feeds: {
        Row: {
          client_id: string | null;
          created_at: string;
          last_fetched_at: string | null;
          token: string;
          trainer_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id?: string | null;
          created_at?: string;
          last_fetched_at?: string | null;
          token: string;
          trainer_id: string;
        };
        Update: {
          client_id?: string | null;
          created_at?: string;
          last_fetched_at?: string | null;
          token?: string;
          trainer_id?: string;
        };
        Relationships: [];
      };
      session_series: {
        Row: {
          client_id: string;
          created_at: string;
          created_by: string | null;
          duration_minutes: number;
          ended_at: string | null;
          ends_on: string | null;
          generated_until: string | null;
          id: string;
          interval_weeks: number;
          location: string | null;
          notes: string | null;
          previous_series_id: string | null;
          start_time: string;
          starts_on: string;
          trainer_id: string;
          training_type_id: string | null;
          updated_at: string;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          duration_minutes: number;
          ended_at?: string | null;
          ends_on?: string | null;
          generated_until?: string | null;
          id?: string;
          interval_weeks?: number;
          location?: string | null;
          notes?: string | null;
          previous_series_id?: string | null;
          start_time: string;
          starts_on: string;
          trainer_id: string;
          training_type_id?: string | null;
          updated_at?: string;
          weekday: number;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          duration_minutes?: number;
          ended_at?: string | null;
          ends_on?: string | null;
          generated_until?: string | null;
          id?: string;
          interval_weeks?: number;
          location?: string | null;
          notes?: string | null;
          previous_series_id?: string | null;
          start_time?: string;
          starts_on?: string;
          trainer_id?: string;
          training_type_id?: string | null;
          updated_at?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "session_series_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
      session_series_exceptions: {
        Row: {
          created_at: string;
          kind: "conflict" | "skipped";
          reason: "time_off" | "overlap" | "kept" | null;
          series_date: string;
          series_id: string;
          trainer_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: "conflict" | "skipped";
          reason?: "time_off" | "overlap" | "kept" | null;
          series_date: string;
          series_id: string;
          trainer_id: string;
        };
        Update: {
          created_at?: string;
          kind?: "conflict" | "skipped";
          reason?: "time_off" | "overlap" | "kept" | null;
          series_date?: string;
          series_id?: string;
          trainer_id?: string;
        };
        Relationships: [];
      };
      session_private_notes: {
        Row: {
          body: string;
          created_at: string;
          session_id: string;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          session_id: string;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          session_id?: string;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_private_notes_trainer_id_session_id_fkey";
            columns: ["trainer_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "training_sessions";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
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
          late_cancel_deducts: boolean;
          late_cancel_hours: number;
          max_booking_horizon_days: number;
          min_booking_notice_minutes: number;
          no_show_deducts: boolean;
          phone: string | null;
          request_hold_hours: number;
          session_price: number | null;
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
          late_cancel_deducts?: boolean;
          late_cancel_hours?: number;
          max_booking_horizon_days?: number;
          min_booking_notice_minutes?: number;
          no_show_deducts?: boolean;
          phone?: string | null;
          request_hold_hours?: number;
          session_price?: number | null;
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
          late_cancel_deducts?: boolean;
          late_cancel_hours?: number;
          max_booking_horizon_days?: number;
          min_booking_notice_minutes?: number;
          no_show_deducts?: boolean;
          phone?: string | null;
          request_hold_hours?: number;
          session_price?: number | null;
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
          client_package_id: string | null;
          created_at: string;
          ends_at: string;
          id: string;
          late_cancellation: boolean;
          location: string | null;
          notes: string | null;
          origin: Database["public"]["Enums"]["session_origin"];
          price: number | null;
          series_date: string | null;
          series_detached: boolean;
          series_id: string | null;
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
          client_package_id?: string | null;
          created_at?: string;
          ends_at: string;
          id?: string;
          late_cancellation?: boolean;
          location?: string | null;
          notes?: string | null;
          origin?: Database["public"]["Enums"]["session_origin"];
          price?: number | null;
          series_date?: string | null;
          series_detached?: boolean;
          series_id?: string | null;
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
          client_package_id?: string | null;
          created_at?: string;
          ends_at?: string;
          id?: string;
          late_cancellation?: boolean;
          location?: string | null;
          notes?: string | null;
          origin?: Database["public"]["Enums"]["session_origin"];
          price?: number | null;
          series_date?: string | null;
          series_detached?: boolean;
          series_id?: string | null;
          starts_at?: string;
          status?: Database["public"]["Enums"]["session_status"];
          time_range?: never;
          trainer_id?: string;
          training_type_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "training_sessions_series_fkey";
            columns: ["trainer_id", "series_id"];
            isOneToOne: false;
            referencedRelation: "session_series";
            referencedColumns: ["trainer_id", "id"];
          },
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
      client_packages: {
        Row: {
          cancelled_at: string | null;
          client_id: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          expires_on: string | null;
          id: string;
          name: string;
          note: string | null;
          price: number | null;
          purchased_on: string;
          session_count: number;
          template_id: string | null;
          trainer_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string | null;
          client_id: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          expires_on?: string | null;
          id?: string;
          name: string;
          note?: string | null;
          price?: number | null;
          purchased_on: string;
          session_count: number;
          template_id?: string | null;
          trainer_id: string;
          updated_at?: string;
        };
        Update: {
          cancelled_at?: string | null;
          client_id?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          expires_on?: string | null;
          id?: string;
          name?: string;
          note?: string | null;
          price?: number | null;
          purchased_on?: string;
          session_count?: number;
          template_id?: string | null;
          trainer_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_packages_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "client_packages_trainer_id_template_id_fkey";
            columns: ["trainer_id", "template_id"];
            isOneToOne: false;
            referencedRelation: "package_templates";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "client_packages_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
      package_templates: {
        Row: {
          created_at: string;
          currency: string;
          id: string;
          is_active: boolean;
          name: string;
          price: number | null;
          session_count: number;
          trainer_id: string;
          updated_at: string;
          validity_days: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          price?: number | null;
          session_count: number;
          trainer_id: string;
          updated_at?: string;
          validity_days?: number | null;
        };
        Update: {
          created_at?: string;
          currency?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          price?: number | null;
          session_count?: number;
          trainer_id?: string;
          updated_at?: string;
          validity_days?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "package_templates_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
      package_transactions: {
        Row: {
          client_id: string;
          client_package_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: Database["public"]["Enums"]["package_transaction_kind"];
          new_expires_on: string | null;
          note: string | null;
          previous_expires_on: string | null;
          session_id: string | null;
          session_status: Database["public"]["Enums"]["session_status"] | null;
          sessions_delta: number;
          trainer_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          client_package_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["package_transaction_kind"];
          new_expires_on?: string | null;
          note?: string | null;
          previous_expires_on?: string | null;
          session_id?: string | null;
          session_status?: Database["public"]["Enums"]["session_status"] | null;
          sessions_delta: number;
          trainer_id: string;
        };
        Update: {
          client_id?: string;
          client_package_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["package_transaction_kind"];
          new_expires_on?: string | null;
          note?: string | null;
          previous_expires_on?: string | null;
          session_id?: string | null;
          session_status?: Database["public"]["Enums"]["session_status"] | null;
          sessions_delta?: number;
          trainer_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "package_transactions_trainer_id_client_id_client_package_id_fkey";
            columns: ["trainer_id", "client_id", "client_package_id"];
            isOneToOne: false;
            referencedRelation: "client_packages";
            referencedColumns: ["trainer_id", "client_id", "id"];
          },
          {
            foreignKeyName: "package_transactions_trainer_id_session_id_fkey";
            columns: ["trainer_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "training_sessions";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "package_transactions_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
      money_transactions: {
        Row: {
          amount: number;
          auto_voided: boolean;
          client_id: string;
          client_package_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          description: string | null;
          id: string;
          is_auto: boolean;
          kind: Database["public"]["Enums"]["money_transaction_kind"];
          method: Database["public"]["Enums"]["payment_method"] | null;
          note: string | null;
          occurred_on: string;
          session_id: string | null;
          source: Database["public"]["Enums"]["charge_source"] | null;
          trainer_id: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          auto_voided?: boolean;
          client_id: string;
          client_package_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          description?: string | null;
          id?: string;
          is_auto?: boolean;
          kind: Database["public"]["Enums"]["money_transaction_kind"];
          method?: Database["public"]["Enums"]["payment_method"] | null;
          note?: string | null;
          occurred_on: string;
          session_id?: string | null;
          source?: Database["public"]["Enums"]["charge_source"] | null;
          trainer_id: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          auto_voided?: boolean;
          client_id?: string;
          client_package_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          description?: string | null;
          id?: string;
          is_auto?: boolean;
          kind?: Database["public"]["Enums"]["money_transaction_kind"];
          method?: Database["public"]["Enums"]["payment_method"] | null;
          note?: string | null;
          occurred_on?: string;
          session_id?: string | null;
          source?: Database["public"]["Enums"]["charge_source"] | null;
          trainer_id?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "money_transactions_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
          {
            foreignKeyName: "money_transactions_trainer_id_client_id_client_package_id_fkey";
            columns: ["trainer_id", "client_id", "client_package_id"];
            isOneToOne: false;
            referencedRelation: "client_packages";
            referencedColumns: ["trainer_id", "client_id", "id"];
          },
          {
            foreignKeyName: "money_transactions_trainer_id_session_id_fkey";
            columns: ["trainer_id", "session_id"];
            isOneToOne: false;
            referencedRelation: "training_sessions";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
    };
    Views: {
      exercise_progress: {
        Row: {
          client_id: string;
          entry_id: string;
          est_1rm: number | null;
          exercise_id: string;
          max_reps: number | null;
          max_seconds: number | null;
          max_weight: number | null;
          reps_at_max: number | null;
          session_id: string;
          sets_done: number;
          starts_at: string;
          total_reps: number;
          volume: number;
        };
        Relationships: [];
      };
      client_package_balances: {
        Row: {
          cancelled_at: string | null;
          client_id: string;
          created_at: string;
          currency: string;
          expires_on: string | null;
          id: string;
          name: string;
          note: string | null;
          price: number | null;
          purchased_on: string;
          session_count: number;
          sessions_adjusted: number;
          sessions_left: number;
          sessions_used: number;
          state: "active" | "upcoming" | "used_up" | "expired" | "cancelled";
          template_id: string | null;
          trainer_id: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_packages_trainer_id_client_id_fkey";
            columns: ["trainer_id", "client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["trainer_id", "id"];
          },
        ];
      };
      client_money_balances: {
        Row: {
          balance: number;
          charged: number;
          client_id: string;
          currency: string;
          last_payment_on: string | null;
          paid: number;
          trainer_id: string;
        };
        Relationships: [];
      };
      money_charge_status: {
        Row: {
          amount: number;
          client_id: string;
          client_package_id: string | null;
          created_at: string;
          currency: string;
          description: string | null;
          id: string;
          is_auto: boolean;
          occurred_on: string;
          open_amount: number;
          paid_amount: number;
          session_id: string | null;
          source: Database["public"]["Enums"]["charge_source"];
          state: "paid" | "partly_paid" | "unpaid";
          trainer_id: string;
        };
        Relationships: [];
      };
    };
    Functions: {
      add_workout_exercise: { Args: { p_exercise_id: string; p_session_workout_id: string }; Returns: string };
      copy_training_plan: { Args: { p_client_id: string | null; p_plan_id: string }; Returns: string };
      start_session_workout: { Args: { p_plan_workout_id?: string; p_session_id: string }; Returns: string };
      accept_client_invite: { Args: { p_token: string }; Returns: string };
      add_client_charge: {
        Args: {
          p_amount: number;
          p_charged_on?: string;
          p_client_id: string;
          p_description: string | null;
          p_note?: string;
          p_session_id?: string;
        };
        Returns: string;
      };
      adjust_client_package: {
        Args: { p_note: string; p_package_id: string; p_sessions: number };
        Returns: undefined;
      };
      approve_booking_request: { Args: { p_note?: string; p_request_id: string }; Returns: string };
      assign_client_package: {
        Args: {
          p_client_id: string;
          p_expires_on?: string;
          p_note?: string;
          p_price?: number;
          p_purchased_on?: string;
          p_session_count?: number;
          p_template_id: string;
        };
        Returns: string;
      };
      create_client_membership: {
        Args: {
          p_client_id: string;
          p_expires_on?: string;
          p_name: string;
          p_note?: string;
          p_price?: number;
          p_purchased_on?: string;
          p_session_count: number;
        };
        Returns: string;
      };
      book_session: {
        Args: {
          p_client_id: string;
          p_ends_at: string;
          p_location?: string;
          p_membership?: Json;
          p_notes?: string;
          p_package_id?: string;
          p_paid_method?: Database["public"]["Enums"]["payment_method"];
          p_payment_note?: string;
          p_price?: number;
          p_starts_at: string;
        };
        Returns: string;
      };
      calendar_feed: { Args: { p_token: string }; Returns: Json };
      cancel_sessions_in_time_off: { Args: { p_blocked_id: string }; Returns: number };
      change_series: {
        Args: {
          p_from: string;
          p_location?: string | null;
          p_minutes: number;
          p_notes?: string | null;
          p_series_id: string;
          p_shift_days: number;
          p_start_time: string;
        };
        Returns: Json;
      };
      create_series: {
        Args: {
          p_client_id: string;
          p_ends_on?: string | null;
          p_interval_weeks?: number;
          p_location?: string | null;
          p_minutes: number;
          p_notes?: string | null;
          p_start_time: string;
          p_starts_on: string;
        };
        Returns: Json;
      };
      end_series: { Args: { p_from: string; p_reason?: string | null; p_series_id: string }; Returns: number };
      mark_notifications_read: { Args: { p_ids?: string[] }; Returns: number };
      place_series_date: {
        Args: { p_date: string; p_minutes: number; p_series_id: string; p_starts_at: string };
        Returns: string;
      };
      reset_calendar_feed: { Args: { p_client_id?: string | null }; Returns: string };
      retry_series_date: { Args: { p_date: string; p_series_id: string }; Returns: string };
      skip_series_date: { Args: { p_date: string; p_series_id: string }; Returns: undefined };
      top_up_series: { Args: { p_trainer_id?: string }; Returns: undefined };
      cancel_client_package: { Args: { p_note?: string; p_package_id: string }; Returns: undefined };
      change_client_package_expiry: {
        Args: { p_expires_on: string | null; p_note?: string; p_package_id: string };
        Returns: undefined;
      };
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
      record_client_payment: {
        Args: {
          p_amount: number;
          p_client_id: string;
          p_method?: Database["public"]["Enums"]["payment_method"];
          p_note?: string;
          p_paid_on?: string;
        };
        Returns: string;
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
      set_session_package: {
        Args: { p_package_id: string | null; p_session_id: string };
        Returns: undefined;
      };
      update_my_client_info: {
        Args: {
          p_birth_date: string | null;
          p_client_id: string;
          p_emergency_contact: string | null;
          p_goals: string | null;
          p_health_notes: string | null;
          p_height_cm?: number | null;
          p_phone: string | null;
          p_start_weight_kg?: number | null;
          p_target_weight_kg?: number | null;
        };
        Returns: undefined;
      };
      void_money_transaction: { Args: { p_id: string; p_reason?: string }; Returns: undefined };
      withdraw_booking_request: { Args: { p_request_id: string }; Returns: undefined };
    };
    Enums: {
      app_locale: "en" | "ru" | "cs";
      booking_mode: "automatic" | "manual";
      booking_request_kind: "new" | "change";
      booking_request_status: "pending" | "approved" | "rejected" | "expired" | "withdrawn";
      cancelled_by: "trainer" | "client";
      charge_source: "membership" | "session" | "manual";
      client_status: "active" | "inactive";
      exercise_kind: "weight_reps" | "reps" | "time";
      muscle_group: "legs" | "glutes" | "back" | "chest" | "shoulders" | "arms" | "core" | "full_body" | "cardio";
      money_transaction_kind: "charge" | "payment";
      package_transaction_kind:
        | "purchase"
        | "session_used"
        | "session_returned"
        | "adjustment"
        | "expiry_change"
        | "cancellation";
      payment_method: "cash" | "bank_transfer" | "card" | "other";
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
      charge_source: ["membership", "session", "manual"],
      client_status: ["active", "inactive"],
      exercise_kind: ["weight_reps", "reps", "time"],
      muscle_group: ["legs", "glutes", "back", "chest", "shoulders", "arms", "core", "full_body", "cardio"],
      money_transaction_kind: ["charge", "payment"],
      package_transaction_kind: ["purchase", "session_used", "session_returned", "adjustment", "expiry_change", "cancellation"],
      payment_method: ["cash", "bank_transfer", "card", "other"],
      session_origin: ["trainer", "client_auto_booking", "request_approval"],
      session_status: ["confirmed", "completed", "cancelled", "no_show"],
    },
  },
} as const;
