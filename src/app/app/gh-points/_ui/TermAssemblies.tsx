import {
  ASSEMBLY_KINDS,
  type assemblyStatusFor,
  attendedRequired,
  requiredTotal,
} from "@/modules/participation";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";

type AssemblyStatus = Awaited<ReturnType<typeof assemblyStatusFor>>;

function AssemblyRow({
  item: { occasion, status },
}: {
  item: AssemblyStatus["assemblies"][number];
}) {
  const kindLabels = tLabels("T-546", ASSEMBLY_KINDS);
  const [signedLabel, pending, missedLabel] = tList("T-547");
  const signed = status === "APPROVED";
  const missed = !signed && occasion.checkInClosesAt < new Date();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-3">
      <span className="flex flex-col">
        <span className="font-semibold">{occasion.title}</span>
        <span className="text-sm text-tinta-suave">
          {kindLabels[occasion.assemblyKind ?? "ORDINARY"] ?? ""}
          {" · "}
          {formatDateTime(occasion.startsAt)}
        </span>
      </span>
      {missed ? (
        // Naranja sobre fondo claro no da contraste AA en texto pequeño: va como insignia.
        <Insignia fondo="naranja">{missedLabel}</Insignia>
      ) : (
        <span className={`text-sm font-semibold ${signed ? "" : "text-tinta-suave"}`}>
          {signed ? signedLabel : pending}
        </span>
      )}
    </li>
  );
}

export function TermAssemblies({ requirement, compliance, assemblies }: AssemblyStatus) {
  return (
    <section aria-labelledby="asambleas" className="flex flex-col gap-4">
      <h2 id="asambleas" className="text-display-md">
        {t("T-544")}
      </h2>
      <p className="font-semibold">
        {t("T-545", {
          n: attendedRequired(requirement, compliance),
          total: requiredTotal(requirement),
        })}
      </p>
      {assemblies.length === 0 ? (
        <p className="text-tinta-suave">{t("T-643")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {assemblies.map((item) => (
            <AssemblyRow key={item.occasion.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
