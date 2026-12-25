import type { assemblyOverview } from "@/modules/participation";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PlainTable } from "../../_kit/PlainTable";

export type AssemblyRequirement = Awaited<ReturnType<typeof assemblyOverview>>[number];

const FILTERS = ["todos", "cumplen", "no-cumplen", "ajustados"] as const;
type Filter = (typeof FILTERS)[number];

const MATCHES: Record<Filter, (row: AssemblyRequirement) => boolean> = {
  todos: () => true,
  cumplen: (row) => row.compliance.compliant,
  "no-cumplen": (row) => !row.compliance.compliant,
  ajustados: (row) => row.requirement.adjusted,
};

function FilterNav({ base, filter }: { base: string; filter: Filter }) {
  const filterLabels = tLabels("T-639", FILTERS);
  return (
    <nav aria-label={tList("T-638")[5]} className="flex flex-wrap gap-2">
      {FILTERS.map((key) => (
        <Link
          key={key}
          href={`${base}&filtro=${key}`}
          aria-current={key === filter ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm font-semibold ${
            key === filter ? "bg-oe-navy text-oe-paper" : "border border-borde text-titulo"
          }`}
        >
          {filterLabels[key] ?? key}
        </Link>
      ))}
    </nav>
  );
}

function ComplianceRow({ row, base }: { row: AssemblyRequirement; base: string }) {
  const [si, no, cumple, noCumple, ajustado] = tList("T-642");
  const { requirement, compliance } = row;
  return (
    <tr className="border-borde border-t">
      <td className="py-2 pr-4 font-semibold">
        {row.anonymized ? (
          t("T-223")
        ) : (
          <Link href={`/admin/personas/${row.personId}?pestana=participacion`}>{row.name}</Link>
        )}
        {requirement.adjusted ? (
          <span className="ml-2 text-xs text-tinta-suave">{ajustado}</span>
        ) : null}
      </td>
      <td className="py-2 pr-4 tabular-nums">{requirement.requiredOrdinary}</td>
      <td className="py-2 pr-4 tabular-nums">{compliance.ordinaryAttended}</td>
      <td className="py-2 pr-4">
        {requirement.requiresBoardElection ? (compliance.boardElectionAttended ? si : no) : "—"}
      </td>
      <td className="py-2 pr-4 tabular-nums">
        {requirement.requiresRunoff
          ? `${compliance.runoffAttendedCount ?? Number(compliance.runoffAttended)} / ${requirement.requiredRunoffs ?? 1}`
          : "—"}
      </td>
      <td className="py-2 pr-4">
        <Insignia fondo={compliance.compliant ? "amarillo" : "naranja"}>
          {compliance.compliant ? cumple : noCumple}
        </Insignia>
      </td>
      <td className="py-2">
        <Link
          href={`${base}&accion=ajustar&personId=${row.personId}`}
          className="boton-secundario min-h-8 px-3 py-1 text-xs"
        >
          {tList("T-640")[0]}
        </Link>
      </td>
    </tr>
  );
}

/** El cumplimiento de cada persona, con su filtro y el paso a ajustarle el requisito. */
export function Compliance({
  rows,
  base,
  requested,
}: {
  rows: AssemblyRequirement[];
  base: string;
  /** El filtro que pide la dirección; uno desconocido deja todas las filas. */
  requested: string;
}) {
  const filter = FILTERS.find((item) => item === requested) ?? "todos";
  const columns = tList("T-638");
  return (
    <section aria-label={columns[5]} className="flex flex-col gap-3">
      <FilterNav base={base} filter={filter} />
      <PlainTable label={tList("T-665")[0]} columns={columns} withActions>
        {rows.filter(MATCHES[filter]).map((row) => (
          <ComplianceRow key={row.personId} row={row} base={base} />
        ))}
      </PlainTable>
    </section>
  );
}
