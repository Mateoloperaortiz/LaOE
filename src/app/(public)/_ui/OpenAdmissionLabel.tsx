import { t } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";

/** Que la admisión está abierta y hasta cuándo recibe, si tiene cierre: las dos partes de T-5034. */
export function OpenAdmissionLabel({ closesAt }: { closesAt: Date | null }) {
  const [abierta, cierra] = t("T-5034", { fecha: closesAt ? formatDate(closesAt) : "" }).split(
    " · ",
  );
  return (
    <>
      <span className="portal-afiche-etiqueta">{abierta}</span>
      {closesAt ? <span>{cierra}</span> : null}
    </>
  );
}
