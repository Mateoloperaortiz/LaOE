import { ActionButton } from "@/app/admin/permanencia/_ui/forms";
import type { TableView } from "@/modules/permanence";
import { tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { applyTemplateAction, copyPreviousAction, lockTableAction } from "../actions";

/** Lo que GH puede hacerle a la tabla que muestra la página; `fields` la identifica. */
export function TableActions({
  view,
  base,
  fields,
}: {
  view: TableView;
  base: string;
  fields: Record<string, string>;
}) {
  const [create, copy, reference, preview, lock, unlock, comment] = tList("T-715");
  return (
    <>
      <Link href={`${base}&accion=nueva`} className="boton-calido min-h-9 px-3 py-1 text-sm">
        {create}
      </Link>
      {view.rules.length === 0 ? (
        <>
          <ActionButton action={copyPreviousAction} fields={fields}>
            {copy}
          </ActionButton>
          <ActionButton action={applyTemplateAction} fields={fields}>
            {reference}
          </ActionButton>
        </>
      ) : (
        <Link
          href={`${base}&accion=impacto`}
          className="boton-secundario min-h-9 px-3 py-1 text-sm"
        >
          {preview}
        </Link>
      )}
      {view.committeeId ? (
        <>
          <ActionButton
            action={lockTableAction}
            fields={{ ...fields, locked: view.lockedAt ? "0" : "1" }}
          >
            {view.lockedAt ? unlock : lock}
          </ActionButton>
          <Link
            href={`${base}&accion=comentar`}
            className="boton-secundario min-h-9 px-3 py-1 text-sm"
          >
            {comment}
          </Link>
        </>
      ) : null}
    </>
  );
}
