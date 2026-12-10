import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/lib/i18n/server";

export async function SignOutButton() {
  const { t } = await getI18n();
  return (
    <form action="/auth/signout" method="post">
      <Button variant="outline" className="w-full" type="submit">
        <LogOut /> {t.common.signOut}
      </Button>
    </form>
  );
}
