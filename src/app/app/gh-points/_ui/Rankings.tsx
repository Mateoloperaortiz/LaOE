import type { ReactNode } from "react";
import { t, tLabels } from "@/shared/copy";
import { BOARDS } from "../point-routes";
import { PillLink } from "./PillLink";

type Board = (typeof BOARDS)[number];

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
          <PillLink
            key={key}
            href={`/app/gh-points?semestre=${termId}&tablero=${key}`}
            current={key === board}
          >
            {labels[key]}
          </PillLink>
        ))}
      </nav>
      {board !== "comites" && <p className="max-w-prose text-sm text-tinta-suave">{t("T-551")}</p>}
      {children}
    </section>
  );
}
