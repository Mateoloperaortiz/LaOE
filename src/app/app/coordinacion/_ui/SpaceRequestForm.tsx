import { createId } from "@paralleldrive/cuid2";
import { sourceParam } from "@/app/_lib/source-param";
import type { SpaceCatalogView } from "@/modules/inventory";
import { tList } from "@/shared/copy";
import { requestSpaceAction } from "../actions";
import { LabeledText } from "./LabeledText";

export function SpaceRequestForm({
  spaces,
  sources,
}: {
  spaces: SpaceCatalogView["spaces"];
  sources: SpaceCatalogView["sources"];
}) {
  const [title, space, logistics, starts, ends, purpose, send] = tList("T-5197");
  return (
    <form action={requestSpaceAction} className="grid gap-3 rounded-tarjeta bg-superficie p-4">
      <h3>{title}</h3>
      <input type="hidden" name="id" value={createId()} />
      <label>
        {space}
        <select className="campo w-full" required name="space">
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {logistics}
        <select className="campo w-full" required name="source">
          {sources.map((s) => (
            <option key={s.id} value={sourceParam(s)}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-3">
        <label>
          {starts}
          <input className="campo block" type="datetime-local" required name="startsAt" />
        </label>
        <label>
          {ends}
          <input className="campo block" type="datetime-local" required name="endsAt" />
        </label>
      </div>
      <LabeledText label={purpose} required name="purpose" minLength={3} maxLength={1000} />
      <button className="boton-primario justify-self-start" type="submit">
        {send}
      </button>
    </form>
  );
}
