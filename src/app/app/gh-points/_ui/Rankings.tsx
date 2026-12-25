import type { ReactNode } from "react";
import { POINT_BOARDS } from "@/app/_lib/point-routes";
import { t, tLabels } from "@/shared/copy";
import { Section } from "../../_ui/Section";
import { PillLink } from "./PillLink";

type Board = (typeof POINT_BOARDS)[number];

export function Rankings({
  termId,
  board,
  children,
}: {
  termId: string;
  board: Board;
  children: ReactNode;
}) {
  const labels = tLabels("T-083", POINT_BOARDS);
  return (
    <Section id="rankings" title={t("T-539")} gap={4} display>
      <nav aria-label={t("T-539")} className="flex flex-wrap gap-2">
        {POINT_BOARDS.map((key) => (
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
    </Section>
  );
}
