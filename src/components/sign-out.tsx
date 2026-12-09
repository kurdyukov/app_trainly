import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/lib/i18n";

export function SignOutButton() {
  const t = getMessages();
  return (
    <form action="/auth/signout" method="post">
      <Button variant="outline" className="w-full" type="submit">
        <LogOut /> {t.common.signOut}
      </Button>
    </form>
  );
}
