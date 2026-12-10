import { getI18n } from "@/lib/i18n/server";
import { setLanguage } from "@/lib/i18n/actions";
import { LANGUAGE_NAMES, LOCALES } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** English / Čeština / Русский. Works before and after signing in. */
export async function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, t } = await getI18n();
  return (
    <form action={setLanguage} className={cn("grid grid-cols-3 gap-1 rounded-xl bg-muted p-1", className)} aria-label={t.language.title}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="submit"
          name="locale"
          value={l}
          lang={l}
          aria-pressed={l === locale}
          className={cn(
            "rounded-lg px-2 py-2 text-sm font-medium",
            l === locale ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LANGUAGE_NAMES[l]}
        </button>
      ))}
    </form>
  );
}
