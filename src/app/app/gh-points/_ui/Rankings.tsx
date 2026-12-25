import type { ReactNode } from "react";
import { Numeral } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Vacio } from "../../_ui/Vacio";
import { BOARDS } from "../point-routes";

type Board = (typeof BOARDS)[number];
export type PersonStanding = { rank: number; name: string; total: string; mine: boolean };

export function Rankings({
  termId,
  board,
  children,
}: {
  termId: string;
  board: Board;
  children: ReactNode;
}) {
  const labels = tLabels("T-083", BOARDS);
  return (
    <section aria-labelledby="rankings" className="flex flex-col gap-4">
      <h2 id="rankings" className="text-display-md">
        {t("T-539")}
      </h2>
      <nav aria-label={t("T-539")} className="flex flex-wrap gap-2">
        {BOARDS.map((key) => (
          <Link
            key={key}
            href={`/app/gh-points?semestre=${termId}&tablero=${key}`}
            aria-current={key === board ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              key === board ? "bg-oe-navy text-oe-paper" : "border border-borde text-titulo"
            }`}
          >
            {labels[key]}
          </Link>
        ))}
      </nav>
      {board !== "comites" && <p className="max-w-prose text-sm text-tinta-suave">{t("T-551")}</p>}
      {children}
    </section>
  );
}

export function PeopleRanking({ people }: { people: readonly PersonStanding[] }) {
  if (people.length === 0) {
    return <Vacio texto={t("T-542")} elemento="bucle" color="text-oe-blue" />;
  }
  return (
    <ol className="flex list-none flex-col gap-2 p-0">
      {people.map((item) => (
        <li
          key={`${item.rank}-${item.name}`}
          aria-current={item.mine ? "true" : undefined}
          className={`flex items-center gap-4 rounded-[var(--radius-cartel)] border border-borde p-3 ${item.mine ? "bg-oe-yellow-soft text-oe-navy" : "bg-fondo"}`}
        >
          <Numeral
            valor={item.rank}
            className={`w-14 text-display-md ${item.mine ? "text-oe-navy" : "text-titulo"}`}
          />
          <span className="flex-1 text-lg font-semibold">{item.name}</span>
          <span className="font-semibold tabular-nums">{item.total}</span>
        </li>
      ))}
    </ol>
  );
}
