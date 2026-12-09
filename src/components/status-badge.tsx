import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { getMessages } from "@/lib/i18n";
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

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  return <Badge variant={SESSION[status]}>{getMessages().session.status[status]}</Badge>;
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return <Badge variant={REQUEST[status]}>{getMessages().requests.status[status]}</Badge>;
}
