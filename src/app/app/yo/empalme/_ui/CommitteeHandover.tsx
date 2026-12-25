import type { listHandoverDocsFor } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { Markdown } from "@/shared/ui/Markdown";
import { saveHandoverAction, verifyHandoverAction } from "../actions";

type HandoverDoc = Awaited<ReturnType<typeof listHandoverDocsFor>>[number];

/** El documento de un cargo de comité: quien lo tiene lo edita y verifica; quien lo recibe lo lee. */
export function CommitteeHandover({ doc }: { doc: HandoverDoc }) {
  const [, , unverified] = tList("T-4955");
  const id = `${doc.committeeId}-${doc.roleCode}`;
  return (
    <section
      id={doc.committeeId}
      aria-labelledby={`empalme-${id}`}
      className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`empalme-${id}`} className="titulo-seccion">
          {doc.roleLabel} · {doc.committeeName}
        </h2>
        <span className="etiqueta-corta text-tinta-secundaria">
          {doc.verifiedAt
            ? t("T-4959", {
                fecha: formatDate(doc.verifiedAt),
                nombre: doc.verifiedByName ?? "",
              })
            : unverified}
        </span>
      </div>
      {doc.canEdit ? <HandoverForms doc={doc} id={id} /> : <HandoverText body={doc.body} />}
    </section>
  );
}

function HandoverForms({ doc, id }: { doc: HandoverDoc; id: string }) {
  const [save, verify] = tList("T-4955");
  return (
    <>
      <ActionForm action={saveHandoverAction} className="flex flex-col gap-2">
        <input type="hidden" name="committeeId" value={doc.committeeId} />
        <input type="hidden" name="roleCode" value={doc.roleCode} />
        <label htmlFor={`cuerpo-${id}`} className="sr-only">
          {doc.roleLabel}
        </label>
        <textarea
          id={`cuerpo-${id}`}
          name="body"
          rows={10}
          defaultValue={doc.body}
          className="rounded-xl border border-borde bg-fondo p-3 font-mono text-sm"
        />
        <AdminSubmitButton type="submit" className="boton-primario self-start">
          {save}
        </AdminSubmitButton>
      </ActionForm>
      {doc.body && !doc.verifiedAt ? (
        <ActionForm action={verifyHandoverAction}>
          <input type="hidden" name="committeeId" value={doc.committeeId} />
          <input type="hidden" name="roleCode" value={doc.roleCode} />
          <AdminSubmitButton type="submit" className="boton-secundario">
            {verify}
          </AdminSubmitButton>
        </ActionForm>
      ) : null}
    </>
  );
}

function HandoverText({ body }: { body: string }) {
  const [, , , empty, whoWrites] = tList("T-4955");
  return body ? (
    <Markdown source={body} />
  ) : (
    <p className="text-tinta-secundaria">
      {empty} {whoWrites}
    </p>
  );
}
