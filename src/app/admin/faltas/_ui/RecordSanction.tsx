import { getPeopleByIds, listTermRoster, SANCTION_KINDS } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { Button } from "@/shared/ui/Button";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { recordGhSanctionAction } from "../actions";

/** A quién se le puede registrar una falta: los activos del semestre, por nombre. */
export async function listCandidates(termId: string) {
  const roster = await listTermRoster(termId);
  const active = roster.filter((row) => row.status !== "INACTIVE" && row.leftAt === null);
  const people = await getPeopleByIds([...new Set(active.map((row) => row.personId))]);
  return [...people.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, "es-CO"));
}

export function RecordSanction({
  candidates,
}: {
  candidates: Awaited<ReturnType<typeof listCandidates>>;
}) {
  const [person, pickPerson, , back] = tList("T-5098");
  const [kind, cause, reference, occurredOn, until] = tList("T-2230");
  const [record] = tList("T-2232");
  const kinds = tLabels("T-2229", SANCTION_KINDS);
  return (
    <DetailPanel title={record} closeHref="/admin/faltas" closeLabel={back}>
      <p className="text-sm text-tinta-secundaria">{t("T-2231")}</p>
      <form action={recordGhSanctionAction} className="flex flex-col gap-3">
        <Field id="falta-persona" label={person}>
          <Select id="falta-persona" name="personId" required defaultValue="">
            <option value="" disabled>
              {pickPerson}
            </option>
            {candidates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName || item.email}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="falta-tipo" label={kind}>
          <Select id="falta-tipo" name="kind" required>
            {SANCTION_KINDS.map((code) => (
              <option key={code} value={code}>
                {kinds[code]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="falta-causa" label={cause}>
          <TextArea
            id="falta-causa"
            name="cause"
            required
            minLength={5}
            maxLength={1000}
            rows={4}
          />
        </Field>
        <Field id="falta-referencia" label={reference}>
          <TextInput id="falta-referencia" name="reference" maxLength={120} />
        </Field>
        <Field id="falta-fecha" label={occurredOn}>
          <TextInput
            id="falta-fecha"
            name="occurredOn"
            type="date"
            required
            defaultValue={todayKey()}
          />
        </Field>
        <Field id="falta-hasta" label={until}>
          <TextInput id="falta-hasta" name="suspendedUntil" type="date" />
        </Field>
        <Button type="submit" area="operacion" className="self-start">
          {record}
        </Button>
      </form>
    </DetailPanel>
  );
}
