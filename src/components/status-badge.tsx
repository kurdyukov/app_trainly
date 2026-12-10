import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { getI18n } from "@/lib/i18n/server";
import type { RequestStatus, SessionStatus } from "@/lib/types";

const SESSION: Record<SessionStatus, BadgeVariant> = {
  confirmed: "default",
  completed: "success",
  cancelled: "secondary",
  no_show: "destructive",
};
const REQUEST: Record<RequestStatus, BadgeVariant> = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
  expired: "secondary",
  withdrawn: "secondary",
};

export async function SessionStatusBadge({ status }: { status: SessionStatus }) {
  return <Badge variant={SESSION[status]}>{(await getI18n()).t.session.status[status]}</Badge>;
}

export async function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return <Badge variant={REQUEST[status]}>{(await getI18n()).t.requests.status[status]}</Badge>;
}
