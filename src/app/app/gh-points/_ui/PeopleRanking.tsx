import type { peopleBoards } from "@/modules/participation";
import { Numeral } from "@/shared/brand";
import { t } from "@/shared/copy";

type Ranked = Awaited<ReturnType<ReturnType<typeof peopleBoards>["rank"]>>;

/** Los primeros puestos de un tablero de personas; la propia fila va marcada. */
export function PeopleRanking({ people, personId }: { people: Ranked; personId: string }) {
  return (
    <ol className="flex list-none flex-col gap-2 p-0">
      {people.map(({ rank, total, row }) => {
        const name = row.anonymized ? t("T-223") : row.name;
        const mine = row.personId === personId;
        return (
          <li
            key={`${rank}-${name}`}
            aria-current={mine ? "true" : undefined}
            className={`flex items-center gap-4 rounded-[var(--radius-cartel)] border border-borde p-3 ${mine ? "bg-oe-yellow-soft text-oe-navy" : "bg-fondo"}`}
          >
            <Numeral
              valor={rank}
              className={`w-14 text-display-md ${mine ? "text-oe-navy" : "text-titulo"}`}
            />
            <span className="flex-1 text-lg font-semibold">{name}</span>
            <span className="font-semibold tabular-nums">{String(total)}</span>
          </li>
        );
      })}
    </ol>
  );
}
