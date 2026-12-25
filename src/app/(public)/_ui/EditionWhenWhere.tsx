import type { PublicEdition } from "@/modules/events";
import { tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";

/** Las filas de fecha y lugar de una edición, para su `<dl>`; sin lugar, solo la fecha. */
export function EditionWhenWhere({
  edition,
  labelClass,
  dateClass,
  placeClass,
}: {
  edition: PublicEdition;
  labelClass?: string;
  dateClass?: string;
  placeClass?: string;
}) {
  const [when, where] = tList("T-307");
  return (
    <>
      <dt className={labelClass}>{when}</dt>
      <dd className={dateClass}>{formatDateRange(edition.startsAt, edition.endsAt)}</dd>
      {edition.location ? (
        <>
          <dt className={labelClass}>{where}</dt>
          <dd className={placeClass}>{edition.location}</dd>
        </>
      ) : null}
    </>
  );
}
