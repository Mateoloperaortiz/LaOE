import type { listReadyPublicMedia } from "@/modules/content";
import type { listInstitutionalDirectory } from "@/modules/crm";
import { tList } from "@/shared/copy";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { addUnitContactAction, saveDirectoryEntryAction } from "../actions";

type Unit = Awaited<ReturnType<typeof listInstitutionalDirectory>>[number];
type Media = Awaited<ReturnType<typeof listReadyPublicMedia>>;

function EntryForm({ person, media }: { person: Unit["people"][number]; media: Media }) {
  const [functions, handles, published, authorized, photo, noPhoto, save] = tList("T-5145");
  return (
    <form
      action={saveDirectoryEntryAction}
      className="flex flex-col gap-3 border-l-2 border-borde pl-3"
    >
      <h3 className="font-semibold">
        {person.fullName} · {person.role}
      </h3>
      <input type="hidden" name="contactId" value={person.contactId} />
      <Field id={`funciones-${person.contactId}`} label={functions}>
        <TextArea
          id={`funciones-${person.contactId}`}
          name="functions"
          rows={2}
          maxLength={2000}
          defaultValue={person.functions}
        />
      </Field>
      <Field id={`atiende-${person.contactId}`} label={handles}>
        <TextArea
          id={`atiende-${person.contactId}`}
          name="handles"
          rows={2}
          maxLength={2000}
          defaultValue={person.handles}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="published" defaultChecked={person.published} />
        {published}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="photoAuthorized" defaultChecked={person.photoAuthorized} />
        {authorized}
      </label>
      <Field id={`foto-${person.contactId}`} label={photo}>
        <Select
          id={`foto-${person.contactId}`}
          name="photoAssetId"
          defaultValue={person.photoAssetId ?? ""}
        >
          <option value="">{noPhoto}</option>
          {media.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.label}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {save}
      </Button>
    </form>
  );
}

function NewContactForm({ unitId }: { unitId: string }) {
  const [firstName, lastName, email, role, add] = tList("T-5144");
  return (
    <form action={addUnitContactAction} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="organizationId" value={unitId} />
      <Field id={`nombre-${unitId}`} label={firstName}>
        <TextInput id={`nombre-${unitId}`} name="firstName" required maxLength={80} />
      </Field>
      <Field id={`apellido-${unitId}`} label={lastName}>
        <TextInput id={`apellido-${unitId}`} name="lastName" required maxLength={80} />
      </Field>
      <Field id={`correo-${unitId}`} label={email}>
        <TextInput id={`correo-${unitId}`} name="email" type="email" required maxLength={254} />
      </Field>
      <Field id={`cargo-${unitId}`} label={role}>
        <TextInput id={`cargo-${unitId}`} name="role" required minLength={2} maxLength={120} />
      </Field>
      <Button type="submit" variant="secundaria" area="operacion">
        {add}
      </Button>
    </form>
  );
}

/** Una dependencia con su gente, y el formulario para sumar a alguien. */
export function UnitSection({ unit, media }: { unit: Unit; media: Media }) {
  return (
    <section
      aria-labelledby={`unidad-${unit.id}`}
      className="flex flex-col gap-4 rounded-tarjeta border-2 border-borde p-4"
    >
      <h2 id={`unidad-${unit.id}`} className="text-display-md">
        {unit.name}
      </h2>
      {unit.people.map((person) => (
        <EntryForm key={person.contactId} person={person} media={media} />
      ))}
      <NewContactForm unitId={unit.id} />
    </section>
  );
}
