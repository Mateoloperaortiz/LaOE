import { ActionButton } from "@/app/admin/permanencia/_ui/forms";
import type { listCommitteesForSelection } from "@/modules/people";
import type { TableView } from "@/modules/permanence";
import type { TermRow } from "@/modules/terms";
import { Insignia } from "@/shared/brand";
import { tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { lockAllAction } from "../actions";

export type Committee = Awaited<ReturnType<typeof listCommitteesForSelection>>[number];

/** Las tablas de los comités, para abrir una o bloquearlas todas. */
export function CommitteeTables({
  term,
  tables,
  selectedId,
}: {
  term: TermRow;
  tables: { committee: Committee; view: TableView }[];
  selectedId: string | null;
}) {
  const [generalTitle, title] = tList("T-712");
  const base = `/admin/permanencia/reglas?termId=${term.id}`;
  return (
    <section aria-labelledby="tablas-comite" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tablas-comite" className="text-display-md">
          {title}
        </h2>
        <div className="flex items-center gap-2">
          {selectedId ? (
            <Link href={base} className="boton-secundario min-h-9 px-3 py-1 text-sm">
              {generalTitle}
            </Link>
          ) : null}
          <ActionButton action={lockAllAction} fields={{ termId: term.id }}>
            {tList("T-715")[7]}
          </ActionButton>
        </div>
      </div>
      <ul className="grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {tables.map(({ committee, view }) => {
          const active = committee.id === selectedId;
          return (
            <li key={committee.id}>
              <Link
                href={`${base}&comite=${committee.slug}`}
                aria-current={active ? "true" : undefined}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 no-underline ${active ? "border-titulo bg-fondo-suave" : "border-borde bg-fondo"}`}
              >
                <span className="font-semibold">{committee.name}</span>
                <span className="flex items-center gap-2 text-sm">
                  <span className="tabular-nums">
                    {view.sums.veterans} / {term.permanenceCommitteeNominal}
                  </span>
                  <TableState view={view} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TableState({ view }: { view: TableView }) {
  const [empty, open] = tList("T-738");
  if (view.lockedAt) return <Insignia fondo="naranja">{tList("T-715")[4]}</Insignia>;
  if (view.rules.length === 0) return <Insignia fondo="paper">{empty}</Insignia>;
  return <Insignia fondo="sky">{open}</Insignia>;
}
