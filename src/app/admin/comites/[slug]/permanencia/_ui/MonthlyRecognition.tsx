import { MONTHS, monthName, type RecognitionView } from "@/modules/crm";
import type { InternalRoster, RosterMember } from "@/modules/people";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledControl } from "@/shared/ui/LabeledField";
import { PanelForm } from "../../../../_kit/PanelForm";
import { recognizeAction } from "../actions";

/** Los destacados del mes que ya nombró el comité. */
export function MonthlyRecognition({
  base,
  committee,
  members,
  recognitions,
  closed,
}: {
  base: string;
  committee: InternalRoster["committee"];
  members: RosterMember[];
  recognitions: RecognitionView[];
  closed: boolean;
}) {
  return (
    <section aria-labelledby="destacado" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="destacado" className="text-display-md">
          {tList("T-819")[2]}
        </h2>
        {closed ? null : (
          <Link
            href={`${base}?accion=destacado`}
            className="boton-calido min-h-9 px-3 py-1 text-sm"
          >
            {tList("T-778")[1]}
          </Link>
        )}
      </div>
      {recognitions.length === 0 ? (
        <p className="text-tinta-suave">{t("T-702", { comité: committee.name })}</p>
      ) : (
        <ul className="flex list-none flex-wrap gap-2 p-0">
          {recognitions.map((item) => (
            <li key={item.id}>
              <Insignia background={item.announcementId ? "amarillo" : "paper"}>
                {monthName(item.month)} ·{" "}
                {members.find((member) => member.personId === item.personId)?.fullName ??
                  item.title}
              </Insignia>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RecognizePanel({
  slug,
  closeHref,
  members,
}: {
  slug: string;
  closeHref: string;
  members: RosterMember[];
}) {
  const [title, recognize] = tList("T-778");
  const [monthField, personField] = tList("T-779");
  return (
    <PanelForm
      title={title}
      action={recognizeAction}
      hidden={{ slug }}
      closeHref={closeHref}
      submit={recognize}
      warm
    >
      <LabeledControl id="month" label={monthField}>
        <select
          id="month"
          name="month"
          defaultValue={String(new Date().getMonth() + 1)}
          className={inputClass}
        >
          {MONTHS.map((name, index) => (
            <option key={name} value={index + 1}>
              {name}
            </option>
          ))}
        </select>
      </LabeledControl>
      <LabeledControl id="personId" label={personField}>
        <select id="personId" name="personId" required className={inputClass}>
          {members.map((member) => (
            <option key={member.personId} value={member.personId}>
              {member.fullName}
            </option>
          ))}
        </select>
      </LabeledControl>
    </PanelForm>
  );
}
