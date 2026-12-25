import { type Option, SelectField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { listOrganizationOptions } from "@/modules/crm";
import { listEditionOptions } from "@/modules/events";
import { searchPeople } from "@/modules/people";
import { ResourcePanel } from "@/shared/admin-kit";
import { inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { ErrorNotice } from "@/shared/ui/Notice";
import { createCardAction } from "../actions";

type NewCardChoices = Awaited<ReturnType<typeof loadNewCardChoices>>;

export async function loadNewCardChoices(q: string) {
  const [people, organizations, editions] = await Promise.all([
    q ? searchPeople(q) : [],
    listOrganizationOptions(),
    listEditionOptions(),
  ]);
  return { people, organizations, editions };
}

/** Tarjeta nueva: el buscador de personas y el formulario con el sujeto que se elija. */
export function NewCardPanel({
  pipelineId,
  q,
  choices,
  assignees,
  error,
}: {
  pipelineId: string;
  q: string;
  choices: NewCardChoices;
  assignees: readonly Option[];
  error: string;
}) {
  const base = `/admin/pipelines/${pipelineId}`;
  const [person, , edition, title, owner, due] = tList("T-973");
  return (
    <ResourcePanel title={t("T-972")} closeHref={base} closeLabel={t("T-291")}>
      <ErrorNotice look="box">{error}</ErrorNotice>
      <ActionForm key={q} action={base} method="get" className="flex flex-col gap-2">
        <input type="hidden" name="nueva" value="1" />
        <TextField
          id="n-q"
          label={person}
          help={t("T-1054")}
          name="q"
          type="search"
          defaultValue={q}
        />
        <AdminSubmitButton className="boton-secundario self-start">{t("T-250")}</AdminSubmitButton>
      </ActionForm>
      <RecordForm action={createCardAction} hidden={{ pipelineId }} className="flex flex-col gap-4">
        <SubjectPicker searched={q !== ""} choices={choices} />
        <SelectField
          id="n-edition"
          label={edition}
          name="editionId"
          options={choices.editions.map((item) => ({ value: item.id, label: item.label }))}
        />
        <TextField id="n-title" label={title} name="title" />
        <SelectField id="n-owner" label={owner} name="ownerId" options={assignees} />
        <TextField id="n-due" label={due} name="dueAt" type="datetime-local" />
        <AdminSubmitButton className="boton-calido self-start">{t("T-253")}</AdminSubmitButton>
      </RecordForm>
    </ResourcePanel>
  );
}

function SubjectPicker({
  searched,
  choices: { people, organizations },
}: {
  searched: boolean;
  choices: NewCardChoices;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="eyebrow text-xs">{t("T-1055")}</legend>
      {searched && people.length === 0 ? (
        <p className="text-sm text-tinta-suave">{t("T-256")}</p>
      ) : null}
      {people.map((item) => (
        <label key={item.id} htmlFor={`s-${item.id}`} className="flex items-center gap-2 text-sm">
          <input
            id={`s-${item.id}`}
            type="radio"
            name="subject"
            value={`person:${item.id}`}
            required
          />
          <span>
            {item.fullName} <span className="text-tinta-suave">· {item.email}</span>
          </span>
        </label>
      ))}
      <label htmlFor="s-org" className="flex flex-col gap-1 text-sm">
        <span className="eyebrow text-xs">{tList("T-973")[1]}</span>
        <select id="s-org" name="subject" defaultValue="" className={inputClass}>
          <option value="">—</option>
          {organizations.map((item) => (
            <option key={item.id} value={`organization:${item.id}`}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
