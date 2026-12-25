import type { BoardCalendarArea, getBoardEvent } from "@/modules/people";
import { tList } from "@/shared/copy";
import { utcToBogotaInput } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { areaLabel } from "../../_ui/board-area";
import { cancelBoardEventAction, saveBoardEventAction } from "../actions";

type BoardEvent = NonNullable<Awaited<ReturnType<typeof getBoardEvent>>>;

/** Agendar una fecha de la junta; con `event`, editarla o quitarla. */
export function BoardEventForm({
  event,
  areas,
}: {
  event: BoardEvent | null;
  areas: BoardCalendarArea[];
}) {
  const [what, area, starts, ends, place, details] = tList("T-5116");
  const [add, save, remove, cancel] = tList("T-5117");
  return (
    <form
      action={saveBoardEventAction}
      className="flex max-w-xl flex-col gap-3 rounded-tarjeta border-2 border-borde p-4"
    >
      {event ? <input type="hidden" name="eventId" value={event.id} /> : null}
      <Field id="junta-title" label={what}>
        <TextInput
          id="junta-title"
          name="title"
          required
          minLength={2}
          maxLength={200}
          defaultValue={event?.title ?? ""}
        />
      </Field>
      <Field id="junta-area" label={area}>
        <Select id="junta-area" name="area" defaultValue={event?.area ?? "BOARD"}>
          {areas.map((item) => (
            <option key={item} value={item}>
              {areaLabel(item)}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="junta-startsAt" label={starts}>
          <TextInput
            id="junta-startsAt"
            name="startsAt"
            type="datetime-local"
            required
            defaultValue={event ? utcToBogotaInput(event.startsAt) : ""}
          />
        </Field>
        <Field id="junta-endsAt" label={ends}>
          <TextInput
            id="junta-endsAt"
            name="endsAt"
            type="datetime-local"
            required
            defaultValue={event ? utcToBogotaInput(event.endsAt) : ""}
          />
        </Field>
      </div>
      <Field id="junta-location" label={place}>
        <TextInput
          id="junta-location"
          name="location"
          maxLength={300}
          defaultValue={event?.location ?? ""}
        />
      </Field>
      <Field id="junta-description" label={details}>
        <TextArea
          id="junta-description"
          name="description"
          rows={3}
          maxLength={4000}
          defaultValue={event?.description ?? ""}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" area="operacion">
          {event ? save : add}
        </Button>
        {event ? (
          <>
            <Button
              type="submit"
              formAction={cancelBoardEventAction}
              variant="secundaria"
              area="operacion"
            >
              {remove}
            </Button>
            <Link href="/admin/calendario/junta" className="boton-secundario px-4 py-2 text-sm">
              {cancel}
            </Link>
          </>
        ) : null}
      </div>
    </form>
  );
}
