import type { listRequestsByPerson } from "@/modules/crm";
import { t } from "@/shared/copy";
import { Vacio } from "../../_ui/Vacio";
import { RequestCard } from "./RequestCard";

/** Los trámites que la persona ya pidió. */
export function RequestHistory({
  requests,
  withdrawnHref,
}: {
  requests: Awaited<ReturnType<typeof listRequestsByPerson>>;
  withdrawnHref: string;
}) {
  return (
    <section id="solicitudes" aria-labelledby="mis-solicitudes" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mis-solicitudes" className="text-2xl">
          {t("T-877")}
        </h2>
        <p className="text-sm text-tinta-suave">{t("T-1597", { n: requests.length })}</p>
      </div>
      {requests.length === 0 ? (
        <Vacio texto={t("T-875")} />
      ) : (
        <ul className="flex list-none flex-col gap-3 p-0">
          {requests.map((row) => (
            <RequestCard key={row.id} request={row} withdrawnHref={withdrawnHref} />
          ))}
        </ul>
      )}
    </section>
  );
}
