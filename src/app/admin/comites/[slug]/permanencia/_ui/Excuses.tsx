import { ActionButton } from "@/app/admin/permanencia/_ui/forms";
import type { RequestView } from "@/modules/crm";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { decideExcuseAction } from "../actions";

/** Las excusas por decidir de las ocasiones del comité. */
export function Excuses({ slug, excuses }: { slug: string; excuses: RequestView[] }) {
  return (
    <section aria-labelledby="excusas" className="flex flex-col gap-3">
      <h2 id="excusas" className="text-display-md">
        {t("T-2225")}
      </h2>
      {excuses.length === 0 ? (
        <p className="text-sm text-tinta-suave">{t("T-2226")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-3 p-0">
          {excuses.map((excuse) => (
            <Excuse key={excuse.id} slug={slug} excuse={excuse} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Excuse({ slug, excuse }: { slug: string; excuse: RequestView }) {
  const [approve, reject] = tList("T-1001");
  const { reason, evidence } = excuse.payload;
  const reasonId = `excusa-motivo-${excuse.id}`;
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-borde bg-fondo p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{excuse.personName}</span>
        <span className="text-sm text-tinta-suave">{excuse.detail}</span>
      </div>
      {typeof reason === "string" ? (
        <p className="whitespace-pre-wrap break-words text-sm">{reason}</p>
      ) : null}
      {typeof evidence === "string" && evidence ? (
        <p className="break-words text-sm text-tinta-suave">{evidence}</p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <ActionButton
          action={decideExcuseAction}
          fields={{ slug, requestId: excuse.id, decision: "APPROVED" }}
          className="boton-calido"
        >
          {approve}
        </ActionButton>
        <ActionForm action={decideExcuseAction} className="flex flex-wrap items-end gap-2">
          <AdminFormBody>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="requestId" value={excuse.id} />
            <input type="hidden" name="decision" value="REJECTED" />
            <label className="flex flex-col gap-1 text-sm" htmlFor={reasonId}>
              {t("T-1002")}
              <input id={reasonId} name="reason" type="text" className={inputClass} />
            </label>
            <AdminSubmitButton type="submit" className="boton-secundario">
              {reject}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      </div>
    </li>
  );
}
