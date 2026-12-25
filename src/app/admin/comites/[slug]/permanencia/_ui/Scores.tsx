import type { RosterMember } from "@/modules/people";
import type { listLeaderScores, Rule } from "@/modules/permanence";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledControl } from "@/shared/ui/LabeledField";
import { PanelForm } from "../../../../_kit/PanelForm";
import { Section } from "../../../../_kit/Section";
import { scoreAction } from "../actions";

type LeaderScore = Awaited<ReturnType<typeof listLeaderScores>>[number];

function scoreOf(scores: LeaderScore[], rule: Rule, person: RosterMember) {
  return scores.find((item) => item.ruleId === rule.id && item.personId === person.personId);
}

/** Los criterios que puntúa el comité, con una fila por miembro. */
export function Scores({
  base,
  rules,
  members,
  scores,
  closed,
}: {
  base: string;
  rules: Rule[];
  members: RosterMember[];
  scores: LeaderScore[];
  closed: boolean;
}) {
  const title = tList("T-819")[1];
  const membersByName = members.toSorted((a, b) => a.fullName.localeCompare(b.fullName, "es"));
  return (
    <Section id="puntajes" title={title}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-772")}</p>
      {rules.length === 0 ? (
        <p className="text-tinta-suave">{t("T-777")}</p>
      ) : (
        <AdminTableRegion label={title}>
          <table>
            <thead>
              <tr className="text-left">
                <th scope="col">{tList("T-820")[0]}</th>
                {rules.map((rule) => (
                  <th scope="col" key={rule.id}>
                    {rule.label} · {rule.weight}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {membersByName.map((member) => (
                <tr key={member.personId} className="border-borde border-t">
                  <td className="font-semibold">{member.fullName}</td>
                  {rules.map((rule) => {
                    const score = scoreOf(scores, rule, member);
                    return (
                      <td key={rule.id}>
                        <span className="tabular-nums">
                          {score ? `${score.value} / ${rule.weight}` : "—"}
                        </span>
                        {closed ? null : (
                          <Link
                            href={`${base}?accion=puntaje&persona=${member.personId}&regla=${rule.id}`}
                            className="ml-2 underline"
                          >
                            {t("T-252")}
                          </Link>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableRegion>
      )}
    </Section>
  );
}

export function ScorePanel({
  slug,
  closeHref,
  person,
  rule,
  scores,
}: {
  slug: string;
  closeHref: string;
  person: RosterMember;
  rule: Rule;
  scores: LeaderScore[];
}) {
  const [valueField, noteField] = tList("T-773");
  const score = scoreOf(scores, rule, person);
  return (
    <PanelForm
      title={rule.label}
      action={scoreAction}
      hidden={{ slug, personId: person.personId, ruleId: rule.id }}
      closeHref={closeHref}
      warm
    >
      <p className="font-semibold">{person.fullName}</p>
      <LabeledControl
        id="value"
        label={
          <>
            {valueField} · 0 – {rule.weight}
          </>
        }
      >
        <input
          id="value"
          name="value"
          type="number"
          step="0.5"
          min="0"
          max={rule.weight}
          defaultValue={score?.value ?? rule.weight}
          required
          className={inputClass}
        />
      </LabeledControl>
      <LabeledControl id="note" label={noteField}>
        <textarea
          id="note"
          name="note"
          rows={3}
          defaultValue={score?.note ?? ""}
          className={inputClass}
        />
      </LabeledControl>
    </PanelForm>
  );
}
