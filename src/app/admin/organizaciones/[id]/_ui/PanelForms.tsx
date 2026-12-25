import type { ReactNode } from "react";
import { type Option, TaskFields, TextAreaField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { listAllTags, searchPeople } from "@/modules/people";
import { Casilla } from "@/shared/admin-kit/AdminFields";
import { AdminMultiSelect } from "@/shared/admin-kit/AdminMultiSelect";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import {
  addNoteAction,
  createContactAction,
  createTaskAction,
  linkContactAction,
  setTagsAction,
} from "../actions";

// Un formulario por panel de la organización (?accion=contacto|vincular|nota|tarea|etiquetas).

type FormProps = { organizationId: string };

function OrganizationForm({
  organizationId,
  action,
  submit = t("T-253"),
  children,
}: FormProps & {
  action: (formData: FormData) => Promise<void>;
  submit?: string;
  children: ReactNode;
}) {
  return (
    <RecordForm action={action} hidden={{ organizationId }} className="flex flex-col gap-4">
      {children}
      <AdminSubmitButton className="boton-calido self-start">{submit}</AdminSubmitButton>
    </RecordForm>
  );
}

export function NewContactForm({ organizationId }: FormProps) {
  const [firstName, lastName, email, phone, role, primary] = tList("T-953");
  return (
    <OrganizationForm organizationId={organizationId} action={createContactAction}>
      <TextField id="c-firstName" label={firstName} name="firstName" required />
      <TextField id="c-lastName" label={lastName} name="lastName" required />
      <TextField id="c-email" label={email} name="email" type="email" required />
      <TextField id="c-phone" label={phone} name="phone" type="tel" />
      <TextField id="c-role" label={role} name="role" />
      <Casilla id="c-primary" name="isPrimary" label={primary} />
    </OrganizationForm>
  );
}

/** Vincular a alguien que ya está en la casa: el buscador y un formulario por resultado. */
export function LinkContact({
  organizationId,
  q,
  candidates,
}: FormProps & { q: string; candidates: Awaited<ReturnType<typeof searchPeople>> }) {
  const [person, role, primary] = tList("T-952");
  return (
    <div className="flex flex-col gap-4">
      <ActionForm
        key={q}
        action={`/admin/organizaciones/${organizationId}`}
        method="get"
        className="flex flex-col gap-2"
      >
        <input type="hidden" name="accion" value="vincular" />
        <TextField id="v-q" label={person} name="q" type="search" defaultValue={q} />
        <AdminSubmitButton className="boton-secundario self-start">{t("T-250")}</AdminSubmitButton>
      </ActionForm>
      {q && candidates.length === 0 ? <p className="text-tinta-suave">{t("T-256")}</p> : null}
      <ul className="flex list-none flex-col gap-3 p-0">
        {candidates.map((candidate) => (
          <li key={candidate.id}>
            <RecordForm
              action={linkContactAction}
              hidden={{ organizationId, personId: candidate.id }}
              className="flex flex-col gap-2 rounded-xl border border-borde p-3"
            >
              <p className="font-semibold">{candidate.fullName}</p>
              <p className="text-xs text-tinta-suave">{candidate.email}</p>
              <TextField id={`v-role-${candidate.id}`} label={role} name="role" />
              <Casilla id={`v-primary-${candidate.id}`} name="isPrimary" label={primary} />
              <AdminSubmitButton className="boton-calido self-start">
                {tList("T-954")[1]}
              </AdminSubmitButton>
            </RecordForm>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NoteForm({ organizationId }: FormProps) {
  const [addNote] = tList("T-456");
  return (
    <OrganizationForm organizationId={organizationId} action={addNoteAction} submit={addNote}>
      <TextAreaField id="n-body" label={addNote} help={t("T-455")} name="body" rows={6} required />
    </OrganizationForm>
  );
}

export function TaskForm({
  organizationId,
  assignees,
}: FormProps & { assignees: readonly Option[] }) {
  return (
    <OrganizationForm organizationId={organizationId} action={createTaskAction}>
      <TaskFields idPrefix="t" assignees={assignees} />
    </OrganizationForm>
  );
}

export function TagsForm({
  organizationId,
  tags,
  selected,
}: FormProps & { tags: Awaited<ReturnType<typeof listAllTags>>; selected: string[] }) {
  return (
    <OrganizationForm organizationId={organizationId} action={setTagsAction}>
      <AdminMultiSelect
        name="tagIds"
        label={tList("T-951")[4]}
        options={tags.map((item) => ({ value: item.id, label: item.name }))}
        defaultValue={selected}
      />
    </OrganizationForm>
  );
}
