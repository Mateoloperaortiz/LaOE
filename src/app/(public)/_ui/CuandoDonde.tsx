import type { PublicEdition } from "@/modules/events";
import { tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";

/** Las filas de fecha y lugar de una edición, para su `<dl>`; sin lugar, solo la fecha. */
export function CuandoDonde({
  edicion,
  rotulo,
  fecha,
  lugar,
}: {
  edicion: PublicEdition;
  rotulo?: string;
  fecha?: string;
  lugar?: string;
}) {
  const [cuando, donde] = tList("T-307");
  return (
    <>
      <dt className={rotulo}>{cuando}</dt>
      <dd className={fecha}>{formatDateRange(edicion.startsAt, edicion.endsAt)}</dd>
      {edicion.location ? (
        <>
          <dt className={rotulo}>{donde}</dt>
          <dd className={lugar}>{edicion.location}</dd>
        </>
      ) : null}
    </>
  );
}
