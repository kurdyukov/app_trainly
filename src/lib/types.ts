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
