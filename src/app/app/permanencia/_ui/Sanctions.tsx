import type { listSanctionsForPerson } from "@/modules/people";
import { t } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";

type Sanction = Awaited<ReturnType<typeof listSanctionsForPerson>>[number];

export function Sanctions({
  sanctions,
  suspendedUntil,
}: {
  sanctions: Sanction[];
  suspendedUntil: string | null;
}) {
  const liveSanctions = sanctions.filter((item) => item.state === "LIVE");
  return (
    <>
      {suspendedUntil ? (
        <p className="rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
          {t("T-2237", { fecha: formatDay(suspendedUntil) })}
        </p>
      ) : null}
      {sanctions.length > 0 ? (
        <section aria-labelledby="sanciones" className="flex flex-col gap-2">
          <h2 id="sanciones" className="text-display-md">
            {t("T-2235")}
          </h2>
          {liveSanctions.length === 0 ? (
            <p className="text-sm text-tinta-suave">{t("T-2245")}</p>
          ) : (
            <ul className="flex list-none flex-col gap-2 p-0 text-sm">
              {liveSanctions.map((item) => (
                <li key={item.id}>
                  {t("T-2236", {
                    tipo: item.kindLabel,
                    fecha: formatDay(item.occurredOn),
                    causal: item.cause,
                    vence: formatDay(item.expiresOn),
                  })}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </>
  );
}
