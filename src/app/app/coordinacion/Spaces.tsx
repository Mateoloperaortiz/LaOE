import { spaceBookingsFor, spaceCatalogFor } from "@/modules/inventory";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { APP_TIME_ZONE, addDays, atHourIn } from "@/shared/lib/dates-pure";
import { SpaceBooking } from "./_ui/SpaceBooking";
import { SpaceCatalog } from "./_ui/SpaceCatalog";
import { SpaceRequestForm } from "./_ui/SpaceRequestForm";

export async function Spaces({ personId, day }: { personId: string; day: string }) {
  const [catalog, bookings] = await Promise.all([
    spaceCatalogFor(
      personId,
      atHourIn(APP_TIME_ZONE, day, 0),
      atHourIn(APP_TIME_ZONE, addDays(day, 7), 0),
    ),
    spaceBookingsFor(personId),
  ]);
  const [title, , , , , , , emptyCatalog] = tList("T-5196");
  const [, , , , , , , bookingsTitle, emptyBookings] = tList("T-5197");
  if (!catalog.manager && !catalog.sources.length && !bookings.length) {
    return (
      <section className="grid gap-3" aria-labelledby="espacios">
        <h2 id="espacios">{title}</h2>
        <p className="max-w-prose text-tinta-secundaria">{t("T-5309")}</p>
      </section>
    );
  }
  const offered = catalog.spaces.filter((space) => space.active);
  return (
    <section className="grid gap-5" aria-labelledby="espacios">
      <h2 id="espacios">{title}</h2>
      {catalog.manager && <SpaceCatalog spaces={catalog.spaces} />}
      {!catalog.spaces.length && <p>{emptyCatalog}</p>}
      {catalog.booked.length > 0 && (
        <div>
          <h3>{tList("T-5202")[0]}</h3>
          <ul>
            {catalog.booked.map((row) => (
              <li key={row.id}>
                {row.name} · {formatDateTime(row.startsAt)} – {formatDateTime(row.endsAt)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {catalog.sources.length > 0 && offered.length > 0 && (
        <SpaceRequestForm spaces={offered} sources={catalog.sources} />
      )}
      <h3>{bookingsTitle}</h3>
      {!bookings.length && <p>{emptyBookings}</p>}
      {bookings.map((booking) => (
        <SpaceBooking
          key={booking.id}
          booking={booking}
          personId={personId}
          manager={Boolean(catalog.manager)}
        />
      ))}
    </section>
  );
}
