import type { TableView } from "@/modules/permanence";
import { tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { RecordButton } from "../../../_kit/RecordForm";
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
          <RecordButton action={copyPreviousAction} hidden={fields}>
            {copy}
          </RecordButton>
          <RecordButton action={applyTemplateAction} hidden={fields}>
            {reference}
          </RecordButton>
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
          <RecordButton
            action={lockTableAction}
            hidden={{ ...fields, locked: view.lockedAt ? "0" : "1" }}
          >
            {view.lockedAt ? unlock : lock}
          </RecordButton>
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
