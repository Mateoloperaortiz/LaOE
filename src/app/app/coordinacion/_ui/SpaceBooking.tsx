import { SPACE_BOOKING_RELEASES, type spaceBookingsFor } from "@/modules/inventory";
import { APPOINTMENT_KINDS, boardApprovalLabel } from "@/modules/people";
import { tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  cancelSpaceAction,
  decideSpaceAction,
  revokeSpaceAction,
  withdrawSpaceAction,
} from "../actions";

type Booking = Awaited<ReturnType<typeof spaceBookingsFor>>[number];

export function SpaceBooking({
  booking,
  personId,
  manager,
}: {
  booking: Booking;
  personId: string;
  manager: boolean;
}) {
  const seats = tLabels("T-444", APPOINTMENT_KINDS);
  const releases = tLabels("T-5206", SPACE_BOOKING_RELEASES);
  const seat = (as: Booking["decidedAs"]) =>
    as === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_ADMIN;
  return (
    <article id={booking.id} className="grid gap-2 rounded-tarjeta bg-superficie p-4">
      <h4>
        {booking.name} ·{" "}
        {booking.release ? releases[booking.release] : boardApprovalLabel(booking.status)}
      </h4>
      <p>
        {booking.scopeLabel} · {booking.requesterName}
      </p>
      <p>
        {formatDateTime(booking.startsAt)} – {formatDateTime(booking.endsAt)}
      </p>
      <p>{booking.purpose}</p>
      {booking.decidedAt && (
        <p>
          {booking.decidedByName} · {seat(booking.decidedAs)} · {formatDateTime(booking.decidedAt)}{" "}
          {booking.decisionNote}
        </p>
      )}
      {booking.release && booking.releasedAt && (
        <p>
          {releases[booking.release]} · {booking.releasedByName} ·{" "}
          {booking.release === "REVOKED" ? `${seat(booking.releasedAs)} · ` : ""}
          {formatDateTime(booking.releasedAt)} {booking.releaseNote}
        </p>
      )}
      {booking.release ? null : (
        <BookingActions
          booking={booking}
          mine={booking.requesterId === personId}
          manager={manager}
        />
      )}
    </article>
  );
}

function BookingActions({
  booking,
  mine,
  manager,
}: {
  booking: Booking;
  mine: boolean;
  manager: boolean;
}) {
  const [withdraw, cancel, revoke, revokeNote] = tList("T-5207");
  const [, , , , , , , , , decisionNote, approve, reject] = tList("T-5197");
  if (booking.status === "PENDING") {
    return (
      <>
        {mine && <BookingButton action={withdrawSpaceAction} id={booking.id} label={withdraw} />}
        {manager && (
          <form action={decideSpaceAction} className="grid gap-2">
            <input type="hidden" name="id" value={booking.id} />
            <label>
              {decisionNote}
              <textarea className="campo w-full" name="note" maxLength={500} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="boton-primario" name="decision" value="APPROVED">
                {approve}
              </button>
              <button type="submit" className="boton-secundario" name="decision" value="REJECTED">
                {reject}
              </button>
            </div>
          </form>
        )}
      </>
    );
  }
  if (booking.status !== "APPROVED") return null;
  return (
    <>
      {mine && booking.endsAt > new Date() && (
        <BookingButton action={cancelSpaceAction} id={booking.id} label={cancel} />
      )}
      {manager && (
        <form action={revokeSpaceAction} className="grid gap-2">
          <input type="hidden" name="id" value={booking.id} />
          <label>
            {revokeNote}
            <textarea className="campo w-full" name="note" required minLength={2} maxLength={500} />
          </label>
          <button type="submit" className="boton-secundario justify-self-start">
            {revoke}
          </button>
        </form>
      )}
    </>
  );
}

function BookingButton({
  action,
  id,
  label,
}: {
  action: (form: FormData) => Promise<void>;
  id: string;
  label: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="boton-secundario">
        {label}
      </button>
    </form>
  );
}
