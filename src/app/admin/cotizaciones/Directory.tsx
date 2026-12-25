import { createId } from "@paralleldrive/cuid2";
import { withQuery } from "@/app/_lib/search";
import { TextAreaField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { RequiredSelect } from "@/app/admin/_kit/RequiredSelect";
import {
  type CompanionAssignments,
  QUOTE_REVIEWERS,
  type QuoteAccess,
  SUPPLIER_ASPECTS,
  SUPPLIER_EXPERIENCES,
  type SupplierNotes,
  supplierKey,
} from "@/modules/finance";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { optionsOf } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay, todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { QUOTES_PATH } from "./access";
import { assignCompanionAction, supplierNoteAction } from "./actions";

export function Companions({ assignments }: { assignments: CompanionAssignments }) {
  const [label, none, save] = tList("T-5694");
  return (
    <section className="grid min-w-0 gap-4">
      <h2>{t("T-5709", { semestre: assignments.term })}</h2>
      {!assignments.companions.length ? <p>{t("T-5703")}</p> : null}
      <div className="divide-y divide-borde">
        {assignments.committees.map((c) => (
          <RecordForm
            key={c.id}
            action={assignCompanionAction}
            hidden={{ committeeId: c.id, back: withQuery(QUOTES_PATH, { vista: "caf" }) }}
            className="grid min-w-0 items-center gap-3 py-4 lg:grid-cols-[1fr_1fr_auto]"
          >
            <label className="font-semibold" htmlFor={`caf-${c.id}`}>
              {c.name}
              <span className="sr-only"> · {label}</span>
            </label>
            <select
              name="personId"
              id={`caf-${c.id}`}
              defaultValue={c.companionId}
              className={adminFieldClass}
            >
              <option value="">{none}</option>
              {assignments.companions.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.fullName}
                </option>
              ))}
            </select>
            <AdminSubmitButton className="boton-secundario" aria-label={`${save} · ${c.name}`}>
              {save}
            </AdminSubmitButton>
          </RecordForm>
        ))}
      </div>
    </section>
  );
}

const aspects = tLabels("T-5666", SUPPLIER_ASPECTS);
const experiences = tLabels("T-5667", SUPPLIER_EXPERIENCES);
const roles = tLabels("T-5664", QUOTE_REVIEWERS);

function SupplierNoteForm({ supplier: initialSupplier, back }: { supplier: string; back: string }) {
  const [create, when, aspect, experience, note, save] = tList("T-5689");
  const [supplier, service] = tList("T-5670");
  return (
    <section className="grid gap-4">
      <h2>{create}</h2>
      <RecordForm
        action={supplierNoteAction.bind(null, createId())}
        hidden={{ back: withQuery(back, { nuevo: "1" }) }}
        className="grid min-w-0 gap-4"
      >
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <TextField
            id="supplier"
            label={supplier}
            name="supplier"
            required
            minLength={2}
            maxLength={200}
            defaultValue={initialSupplier}
          />
          <TextField
            id="service"
            label={service}
            name="service"
            required
            minLength={2}
            maxLength={200}
          />
          <TextField
            id="occurredOn"
            label={when}
            name="occurredOn"
            type="date"
            required
            max={todayKey()}
          />
          <RequiredSelect
            id="aspect"
            label={aspect}
            defaultValue=""
            options={optionsOf(SUPPLIER_ASPECTS, aspects)}
          />
          <RequiredSelect
            id="experience"
            label={experience}
            defaultValue=""
            options={optionsOf(SUPPLIER_EXPERIENCES, experiences)}
          />
        </div>
        <TextAreaField
          id="note"
          label={note}
          help={t("T-5690")}
          name="note"
          rows={4}
          required
          minLength={2}
          maxLength={1200}
        />
        <div className="flex flex-wrap gap-3">
          <AdminSubmitButton className="boton-primario">{save}</AdminSubmitButton>
          <Link href={back} className="boton-secundario">
            {t("T-5707")}
          </Link>
        </div>
      </RecordForm>
    </section>
  );
}

export function Suppliers({
  access,
  data: { notes, supplier },
  query,
  sourceId,
  newNote,
}: {
  access: QuoteAccess;
  data: SupplierNotes;
  query: string;
  sourceId: string;
  newNote: boolean;
}) {
  const [searchLabel, submit, clear] = tList("T-5688");
  const canWrite = access.vp || access.caf;
  const searched = supplier || query;
  const searchKey = supplierKey(searched);
  const directory = withQuery(QUOTES_PATH, { vista: "proveedores" });
  const back = supplier ? withQuery(directory, { desde: sourceId }) : directory;
  const records = notes.filter((item) =>
    supplier
      ? item.supplierKey === searchKey
      : !searchKey ||
        item.supplierKey.includes(searchKey) ||
        supplierKey(item.service).includes(searchKey),
  );
  if (newNote && canWrite) return <SupplierNoteForm supplier={supplier} back={back} />;
  return (
    <section className="grid min-w-0 gap-5">
      <ActionForm action={QUOTES_PATH} method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="vista" value="proveedores" />
        <div className="min-w-0 flex-[1_1_16rem]">
          <TextField
            key={searched}
            id="q"
            label={searchLabel}
            name="q"
            type="search"
            defaultValue={searched}
            maxLength={200}
          />
        </div>
        <AdminSubmitButton className="boton-secundario">{submit}</AdminSubmitButton>
        {searchKey ? (
          <Link className="inline-flex min-h-11 items-center" href={directory}>
            {clear}
          </Link>
        ) : null}
      </ActionForm>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>{supplier || t("T-5712")}</h2>
        {canWrite ? (
          <Link className="boton-primario" href={withQuery(back, { nuevo: "1" })}>
            {tList("T-5689")[0]}
          </Link>
        ) : null}
      </div>
      {!records.length ? (
        <p className="text-tinta-suave">{t(supplier ? "T-5692" : "T-5691")}</p>
      ) : null}
      <div className="divide-y divide-borde">
        {records.map((item) => (
          <article key={item.id} className="grid gap-2 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3>
                {item.supplier} · {item.service}
              </h3>
              <span className="text-sm text-tinta-suave">
                {formatDay(item.occurredOn)} · {roles[item.role]}
              </span>
            </div>
            <p className="font-semibold text-sm">
              {aspects[item.aspect]} · {experiences[item.experience]}
            </p>
            <p className="max-w-prose whitespace-pre-wrap">{item.note}</p>
          </article>
        ))}
      </div>
      {supplier ? <Link href={QUOTES_PATH}>{t("T-5708")}</Link> : null}
    </section>
  );
}
