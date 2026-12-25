import { createId } from "@paralleldrive/cuid2";
import { withQuery } from "@/app/_lib/search";
import {
  QUOTE_REVIEWERS,
  type QuoteWorkspace,
  SUPPLIER_ASPECTS,
  SUPPLIER_EXPERIENCES,
  supplierKey,
} from "@/modules/finance";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { base } from "./access";
import { assignCompanionAction, supplierNoteAction } from "./actions";

export function Companions({ team }: { team: NonNullable<QuoteWorkspace["team"]> }) {
  const [label, none, save] = tList("T-5694");
  return (
    <section className="grid min-w-0 gap-4">
      <h2>{t("T-5709", { semestre: team.term })}</h2>
      {!team.companions.length ? <p>{t("T-5703")}</p> : null}
      <div className="divide-y divide-borde">
        {team.committees.map((c) => (
          <ActionForm
            key={c.id}
            action={assignCompanionAction}
            className="grid min-w-0 items-center gap-3 py-4 lg:grid-cols-[1fr_1fr_auto]"
          >
            <AdminFormBody>
              <input type="hidden" name="committeeId" value={c.id} />
              <input type="hidden" name="back" value={withQuery(base, { vista: "caf" })} />
              <label className="font-semibold" htmlFor={`caf-${c.id}`}>
                {c.name}
                <span className="sr-only"> · {label}</span>
              </label>
              <select
                name="personId"
                id={`caf-${c.id}`}
                defaultValue={c.companionId}
                className={inputClass}
              >
                <option value="">{none}</option>
                {team.companions.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName}
                  </option>
                ))}
              </select>
              <AdminSubmitButton className="boton-secundario" aria-label={`${save} · ${c.name}`}>
                {save}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        ))}
      </div>
    </section>
  );
}

const aspects = tLabels("T-5666", SUPPLIER_ASPECTS);
const experiences = tLabels("T-5667", SUPPLIER_EXPERIENCES);
const role = tLabels("T-5664", QUOTE_REVIEWERS);

export function Suppliers({
  data,
  query,
  sourceId,
  newNote,
}: {
  data: QuoteWorkspace;
  query: string;
  sourceId: string;
  newNote: boolean;
}) {
  const [searchLabel, submit, clear] = tList("T-5688");
  const [create, when, aspect, experience, note, save] = tList("T-5689");
  const [supplier, service] = tList("T-5670");
  const canWrite = data.access.vp || data.access.caf;
  const q = supplierKey(data.supplier || query);
  const directory = withQuery(base, { vista: "proveedores" });
  const back = data.supplier ? withQuery(directory, { desde: sourceId }) : directory;
  const editor = withQuery(back, { nuevo: "1" });
  const records = data.notes.filter((item) =>
    data.supplier
      ? item.supplierKey === q
      : !q || item.supplierKey.includes(q) || supplierKey(item.service).includes(q),
  );
  if (newNote && canWrite)
    return (
      <section className="grid gap-4">
        <h2>{create}</h2>
        <ActionForm
          action={supplierNoteAction.bind(null, createId())}
          className="grid min-w-0 gap-4"
        >
          <AdminFormBody>
            <input type="hidden" name="back" value={editor} />
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <Campo id="supplier" label={supplier}>
                <input
                  name="supplier"
                  id="supplier"
                  required
                  minLength={2}
                  maxLength={200}
                  className={inputClass}
                  defaultValue={data.supplier}
                />
              </Campo>
              <Campo id="service" label={service}>
                <input
                  name="service"
                  id="service"
                  required
                  minLength={2}
                  maxLength={200}
                  className={inputClass}
                />
              </Campo>
              <Campo id="occurredOn" label={when}>
                <input
                  type="date"
                  name="occurredOn"
                  id="occurredOn"
                  required
                  max={todayKey()}
                  className={inputClass}
                />
              </Campo>
              <Campo id="aspect" label={aspect}>
                <select name="aspect" id="aspect" className={inputClass} required defaultValue="">
                  <option value="" disabled>
                    —
                  </option>
                  {SUPPLIER_ASPECTS.map((a) => (
                    <option key={a} value={a}>
                      {aspects[a]}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo id="experience" label={experience}>
                <select
                  name="experience"
                  id="experience"
                  className={inputClass}
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    —
                  </option>
                  {SUPPLIER_EXPERIENCES.map((e) => (
                    <option key={e} value={e}>
                      {experiences[e]}
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
            <Campo id="note" label={note} help={t("T-5690")}>
              <textarea
                rows={4}
                name="note"
                id="note"
                required
                minLength={2}
                maxLength={1200}
                className={inputClass}
              />
            </Campo>
            <div className="flex flex-wrap gap-3">
              <AdminSubmitButton className="boton-primario">{save}</AdminSubmitButton>
              <Link href={back} className="boton-secundario">
                {t("T-5707")}
              </Link>
            </div>
          </AdminFormBody>
        </ActionForm>
      </section>
    );
  return (
    <section className="grid min-w-0 gap-5">
      <ActionForm action={base} method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="vista" value="proveedores" />
        <div className="min-w-0 flex-[1_1_16rem]">
          <Campo id="q" label={searchLabel}>
            <input
              key={data.supplier || query}
              id="q"
              name="q"
              type="search"
              defaultValue={data.supplier || query}
              className={inputClass}
              maxLength={200}
            />
          </Campo>
        </div>
        <AdminSubmitButton className="boton-secundario">{submit}</AdminSubmitButton>
        {q ? (
          <Link className="inline-flex min-h-11 items-center" href={directory}>
            {clear}
          </Link>
        ) : null}
      </ActionForm>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>{data.supplier || t("T-5712")}</h2>
        {canWrite ? (
          <Link className="boton-primario" href={editor}>
            {create}
          </Link>
        ) : null}
      </div>
      {!records.length ? (
        <p className="text-tinta-suave">{t(data.supplier ? "T-5692" : "T-5691")}</p>
      ) : null}
      <div className="divide-y divide-borde">
        {records.map((item) => (
          <article key={item.id} className="grid gap-2 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3>
                {item.supplier} · {item.service}
              </h3>
              <span className="text-sm text-tinta-suave">
                {formatDate(new Date(`${item.occurredOn}T12:00:00Z`))} · {role[item.role]}
              </span>
            </div>
            <p className="font-semibold text-sm">
              {aspects[item.aspect]} · {experiences[item.experience]}
            </p>
            <p className="max-w-prose whitespace-pre-wrap">{item.note}</p>
          </article>
        ))}
      </div>
      {data.supplier ? <Link href={base}>{t("T-5708")}</Link> : null}
    </section>
  );
}
