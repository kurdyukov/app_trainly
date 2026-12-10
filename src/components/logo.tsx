import { getI18n } from "@/lib/i18n/server";

export async function Logo() {
  const { t } = await getI18n();
  return (
    <div className="flex items-center gap-2">
      <span className="grid size-9 place-items-center rounded-xl bg-primary text-lg font-bold text-primary-foreground">T</span>
      <span className="text-xl font-semibold tracking-tight">{t.app.name}</span>
    </div>
  );
}
