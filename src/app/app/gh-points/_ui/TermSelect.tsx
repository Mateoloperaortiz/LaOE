import type { TermRow } from "@/modules/terms";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";

/** Cambia de semestre sin perder el tablero elegido. */
export function TermSelect({
  terms,
  selected,
  board,
}: {
  terms: readonly Pick<TermRow, "id" | "code">[];
  selected: string;
  board: string;
}) {
  return (
    <ActionForm
      key={selected}
      action="/app/gh-points"
      method="get"
      className="flex items-center gap-2 text-sm"
    >
      <input type="hidden" name="tablero" value={board} />
      <label htmlFor="semestre" className="eyebrow text-xs">
        {t("T-550")}
      </label>
      <select
        id="semestre"
        name="semestre"
        defaultValue={selected}
        className="rounded-xl border-2 border-borde bg-fondo px-3 py-1"
      >
        {terms.map((item) => (
          <option key={item.id} value={item.id}>
            {item.code}
          </option>
        ))}
      </select>
      <button type="submit" className="boton-secundario min-h-8 px-3 py-1 text-sm">
        {t("T-250")}
      </button>
    </ActionForm>
  );
}
