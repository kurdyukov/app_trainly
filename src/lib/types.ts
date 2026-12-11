import type { Database } from "@/lib/supabase/database.types";

type Tables = Database["public"]["Tables"];
export type Trainer = Tables["trainers"]["Row"];
export type Client = Tables["clients"]["Row"];
export type TrainingSession = Tables["training_sessions"]["Row"];
export type BookingRequest = Tables["booking_requests"]["Row"];
export type AvailabilityRule = Tables["availability_rules"]["Row"];
export type BlockedPeriod = Tables["blocked_periods"]["Row"];
export type SessionStatus = Database["public"]["Enums"]["session_status"];
export type RequestStatus = Database["public"]["Enums"]["booking_request_status"];

/** Result of a Server Action, shown by <ActionForm>. */
export type ActionState = { error?: string; ok?: string; data?: Record<string, string> } | null;

export type PackageTemplate = Tables["package_templates"]["Row"];
export type PackageTransaction = Tables["package_transactions"]["Row"];
export type MembershipBalance = Database["public"]["Views"]["client_package_balances"]["Row"];
export type MembershipState = MembershipBalance["state"];

export type MoneyTransaction = Tables["money_transactions"]["Row"];
export type MoneyBalance = Database["public"]["Views"]["client_money_balances"]["Row"];
export type ChargeStatus = Database["public"]["Views"]["money_charge_status"]["Row"];
export type ChargeState = ChargeStatus["state"];
export type PaymentMethod = Database["public"]["Enums"]["payment_method"];

export type SessionSeries = Tables["session_series"]["Row"];
export type SeriesException = Tables["session_series_exceptions"]["Row"];

export type Exercise = Tables["exercises"]["Row"];
export type ExerciseKind = Database["public"]["Enums"]["exercise_kind"];
export type MuscleGroup = Database["public"]["Enums"]["muscle_group"];
export type TrainingPlan = Tables["training_plans"]["Row"];
export type PlanWorkout = Tables["plan_workouts"]["Row"];
export type PlanExercise = Tables["plan_exercises"]["Row"];
export type SessionWorkout = Tables["session_workouts"]["Row"];
export type WorkoutEntry = Tables["workout_entries"]["Row"];
export type WorkoutSet = Tables["workout_sets"]["Row"];
export type ExerciseProgress = Database["public"]["Views"]["exercise_progress"]["Row"];
