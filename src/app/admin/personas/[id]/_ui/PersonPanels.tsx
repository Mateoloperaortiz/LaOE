import { type InteractionView, listInteractions } from "@/modules/crm";
import { assigneeOptions } from "@/modules/crm/admin";
import { DOCUMENT_TYPE_CODES, listAllTags } from "@/modules/people";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { namedOptions } from "@/shared/admin-kit/options";
import { t, tList } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { SelectField, TextAreaField, TextField } from "../../../_kit/fields";
import {
  addNoteAction,
  anonymizeAction,
  createTaskAction,
  editNoteAction,
  setTagsAction,
  updatePersonAction,
} from "../actions";
import { type PanelFrame, PersonPanel } from "./PersonPanel";
import { fullName, type Person } from "./person";

// Los paneles de la ficha que no tocan la membresía: datos, anonimizar, nota, tarea y etiquetas.

export function EditPanel({ frame, person }: { frame: PanelFrame; person: Person }) {
  const campos = tList("T-427");
  const [estudiante, externo] = tList("T-428");
  return (
    <PersonPanel frame={frame} title={tList("T-433")[0]} action={updatePersonAction}>
      <TextField
        id="campo-firstName"
        label={campos[0]}
        name="firstName"
        defaultValue={person.firstName}
        required
      />
      <TextField
        id="campo-lastName"
        label={campos[1]}
        name="lastName"
        defaultValue={person.lastName}
        required
      />
      <TextField
        id="campo-email"
        label={campos[2]}
        help={t("T-512")}
        name="email"
        type="email"
        defaultValue={person.email}
        required
      />
      <SelectField
        id="campo-kind"
        label={campos[7]}
        name="kind"
        defaultValue={person.kind}
        options={[
          { value: "STUDENT", label: estudiante },
          { value: "EXTERNAL", label: externo },
        ]}
      />
      <TextField
        id="campo-preferredName"
        label={campos[3]}
        name="preferredName"
        defaultValue={person.preferredName ?? ""}
      />
      <TextField
        id="campo-phone"
        label={campos[4]}
        name="phone"
        defaultValue={person.phone ?? ""}
      />
      <TextField
        id="campo-personalEmail"
        label={campos[5]}
        name="personalEmail"
        type="email"
        defaultValue={person.personalEmail ?? ""}
      />
      <TextField
        id="campo-program"
        label={campos[6]}
        name="program"
        defaultValue={person.program ?? ""}
      />
      <IdentityFields person={person} />
    </PersonPanel>
  );
}

function IdentityFields({ person }: { person: Person }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-3 font-semibold">{t("T-2014")}</legend>
      <p className="text-sm text-tinta-suave">{t("T-2016")}</p>
      <SelectField
        id="campo-documentType"
        label={t("T-2010")}
        name="documentType"
        defaultValue={person.documentType ?? ""}
        blank="—"
        options={DOCUMENT_TYPE_CODES.map((code) => ({ value: code, label: code }))}
      />
      <TextField
        id="campo-documentNumber"
        label={t("T-2011")}
        name="documentNumber"
        defaultValue={person.documentNumber ?? ""}
        maxLength={80}
      />
      <TextField
        id="campo-epikId"
        label={t("T-2012")}
        name="epikId"
        defaultValue={person.epikId ?? ""}
        maxLength={80}
      />
      <TextField
        id="campo-birthDate"
        label={t("T-2013")}
        name="birthDate"
        type="date"
        defaultValue={person.birthDate ?? ""}
        max={todayKey()}
      />
    </fieldset>
  );
}

export function AnonymizePanel({
  frame,
  person,
  requestedAt,
}: {
  frame: PanelFrame;
  person: Person;
  requestedAt: Date;
}) {
  return (
    <PersonPanel
      frame={frame}
      title={tList("T-433")[4]}
      action={anonymizeAction}
      submit={t("T-441")}
      warm
      intro={
        <p className="text-sm">
          {t("T-440", { nombre: fullName(person), fecha: formatDate(requestedAt) })}
        </p>
      }
    />
  );
}

/** Con `noteId` edita esa nota; sin él, o si ya no está, escribe una nueva. */
export async function NotePanel({ frame, noteId }: { frame: PanelFrame; noteId: string }) {
  const note: InteractionView | undefined = noteId
    ? (await listInteractions(frame.personId, "NOTE")).find((item) => item.id === noteId)
    : undefined;
  const title = tList("T-433")[5];
  return (
    <PersonPanel
      frame={frame}
      title={title}
      action={note ? editNoteAction : addNoteAction}
      submit={tList("T-456")[0]}
    >
      {note ? <input type="hidden" name="noteId" value={note.id} /> : null}
      <TextAreaField
        id="campo-body"
        label={title}
        help={t("T-455")}
        name="body"
        required
        rows={6}
        defaultValue={note?.body ?? ""}
      />
    </PersonPanel>
  );
}

export async function TaskPanel({ frame }: { frame: PanelFrame }) {
  const assignees = await assigneeOptions();
  const [titulo, responsable, vence, , , tipo] = tList("T-459");
  const [general, eliminacion] = tList("T-461");
  return (
    <PersonPanel frame={frame} title={tList("T-433")[6]} action={createTaskAction}>
      <TextField id="campo-title" label={titulo} name="title" required />
      <SelectField
        id="campo-assigneeId"
        label={responsable}
        name="assigneeId"
        defaultValue=""
        blank="—"
        options={assignees}
      />
      <TextField id="campo-dueAt" label={vence} name="dueAt" type="datetime-local" />
      <SelectField
        id="campo-kind-tarea"
        label={tipo}
        name="kind"
        defaultValue="GENERAL"
        options={[
          { value: "GENERAL", label: general },
          { value: "DELETION_REQUEST", label: eliminacion },
        ]}
      />
    </PersonPanel>
  );
}

export async function TagsPanel({ frame, tagIds }: { frame: PanelFrame; tagIds: string[] }) {
  const tags = await listAllTags();
  const title = tList("T-433")[7];
  return (
    <PersonPanel frame={frame} title={title} action={setTagsAction}>
      <AdminMultiSelect
        name="tagIds"
        label={title}
        options={namedOptions(tags)}
        defaultValue={tagIds}
      />
    </PersonPanel>
  );
}
