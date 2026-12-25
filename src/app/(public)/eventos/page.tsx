import type { Metadata } from "next";
import { findNextPublicEditions, listPublishedEvents } from "@/modules/events";
import { t } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { CalendarEventIcon } from "@/shared/ui/icons/CalendarEventIcon";
import { Afiche } from "../_ui/Afiche";
import { EventList } from "../_ui/EventList";
import { withCovers } from "../_ui/event-covers";
import { findOpenAdmission } from "../_ui/open-admission";
import { PortalClosing } from "../_ui/PortalClosing";

export const metadata: Metadata = pageMetadata({
  title: t("T-304"),
  description: t("T-014"),
  path: "/eventos",
});

export default async function EventsPage() {
  const [events, admission] = await Promise.all([listPublishedEvents(), findOpenAdmission()]);
  const [nextEditions, eventsWithCover] = await Promise.all([
    findNextPublicEditions(),
    withCovers(events),
  ]);
  return (
    <>
      <Afiche
        variant="navy"
        title={t("T-304")}
        lead={t("T-014")}
        visual={
          <a href="/api/ics/publico.ics" className="boton-secundario gap-2 text-center">
            <CalendarEventIcon />
            {t("T-308")}
          </a>
        }
      />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        <EventList events={eventsWithCover} nextEditions={nextEditions} level="h2" />
      </div>
      <PortalClosing admission={admission} />
    </>
  );
}
