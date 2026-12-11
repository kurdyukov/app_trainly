import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { CalendarFeed } from "@/components/calendar-feed";
import { siteOrigin } from "@/lib/origin";
import { resetTrainerCalendarFeed } from "../../actions";

export default async function CalendarSettingsPage() {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const { data: feed } = await supabase.from("calendar_feeds").select("token").is("client_id", null).maybeSingle();
  const feedUrl = feed ? `${await siteOrigin()}/cal/${feed.token}.ics` : null;

  return (
    <>
      <PageHeader title={t.calendarSync.title} backHref="/t/settings" />
      <Card className="grid gap-3 p-4">
        <p className="text-sm text-muted-foreground">{t.calendarSync.trainerHint}</p>
        <CalendarFeed url={feedUrl} reset={resetTrainerCalendarFeed} />
      </Card>
    </>
  );
}
