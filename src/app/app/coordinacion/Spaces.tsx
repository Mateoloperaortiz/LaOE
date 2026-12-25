import { loadSpaces } from "@/app/_reads/coordination";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { SpaceBooking } from "./_ui/SpaceBooking";
import { SpaceCatalog } from "./_ui/SpaceCatalog";
import { SpaceRequestForm } from "./_ui/SpaceRequestForm";

export async function Spaces({ personId, day }: { personId: string; day: string }) {
  const { manager, spaces, booked, sources, offered, bookings, empty } = await loadSpaces(
    personId,
    day,
  );
  const [title, , , , , , , emptyCatalog] = tList("T-5196");
  const [, , , , , , , bookingsTitle, emptyBookings] = tList("T-5197");
  if (empty) {
    return (
      <section className="grid gap-3" aria-labelledby="espacios">
        <h2 id="espacios">{title}</h2>
        <p className="max-w-prose text-tinta-secundaria">{t("T-5309")}</p>
      </section>
    );
  }
  return (
    <section className="grid gap-5" aria-labelledby="espacios">
      <h2 id="espacios">{title}</h2>
      {manager && <SpaceCatalog spaces={spaces} />}
      {!spaces.length && <p>{emptyCatalog}</p>}
      {booked.length > 0 && (
        <div>
          <h3>{tList("T-5202")[0]}</h3>
          <ul>
            {booked.map((row) => (
              <li key={row.id}>
                {row.name} · {formatDateTime(row.startsAt)} – {formatDateTime(row.endsAt)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {sources.length > 0 && offered.length > 0 && (
        <SpaceRequestForm spaces={offered} sources={sources} />
      )}
      <h3>{bookingsTitle}</h3>
      {!bookings.length && <p>{emptyBookings}</p>}
      {bookings.map((booking) => (
        <SpaceBooking key={booking.id} booking={booking} personId={personId} manager={manager} />
      ))}
    </section>
  );
}
