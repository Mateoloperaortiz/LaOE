import type { PublicEdition } from "@/modules/events";
import { feedVariant } from "@/shared/brand";
import { t } from "@/shared/copy";
import { EventCard } from "./EventCard";
import type { EventWithCover } from "./event-covers";

/** Los eventos publicados con su próxima edición. */
export function EventList({
  events,
  nextEditions,
  level = "h3",
}: {
  events: EventWithCover[];
  nextEditions: Map<string, PublicEdition>;
  level?: "h2" | "h3";
}) {
  return (
    <>
      {events.length === 0 ? <p>{t("T-5560")}</p> : null}
      <ul className="portal-events grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {events.map((event, index) => (
          <li key={event.id}>
            <EventCard
              event={event}
              nextEdition={nextEditions.get(event.id) ?? null}
              variant={feedVariant(index)}
              level={level}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
