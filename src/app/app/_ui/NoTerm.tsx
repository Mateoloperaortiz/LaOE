import type { ReactNode } from "react";
import { t } from "@/shared/copy";
import { EmptyMessage } from "./EmptyMessage";

/** Una pantalla del semestre cuando no hay ninguno en curso. */
export function NoTerm({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-display-lg">{title}</h1>
      <EmptyMessage text={t("T-548")} />
      {children}
    </div>
  );
}
