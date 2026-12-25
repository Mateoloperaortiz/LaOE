import { SelectField, TextAreaField } from "@/app/admin/_kit/fields";
import { memberOptions } from "@/app/admin/_kit/members";
import { EvaluationBadge, evaluatedBy } from "@/app/admin/permanencia/_ui/groups";
import { type getGroupDetail, teamAreaLabel } from "@/modules/permanence";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { namedOptions } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Areas } from "./Areas";
import { type MacroContext, MacroForm, MemberSelect } from "./Fields";

// Las tres evaluaciones de un integrante, en el orden de T-750.
const EVALUATIONS = ["PENDING", "GOOD", "INSUFFICIENT"] as const;

type Detail = NonNullable<Awaited<ReturnType<typeof getGroupDetail>>>;
type Member = Detail["members"][number];
type MemberRef = { personId: string; fullName: string };
type Edition = { id: string; name: string };

function evaluationLabel(value: (typeof EVALUATIONS)[number]): string {
  return tLabels("T-750", EVALUATIONS)[value] ?? value;
}

function MissingGroup({
  context,
  gap,
  closed,
}: {
  context: MacroContext;
  gap: boolean;
  closed: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-4">
      <p className="max-w-prose text-tinta-suave">{t(gap ? "T-2386" : "T-2348")}</p>
      {!closed ? (
        <MacroForm context={context} operation="prepare">
          <AdminSubmitButton className="boton-primario" type="submit">
            {t(gap ? "T-2385" : "T-2349")}
          </AdminSubmitButton>
        </MacroForm>
      ) : null}
    </div>
  );
}

function MemberActions({ context, member }: { context: MacroContext; member: Member }) {
  const removeLabel = tList("T-748")[1];
  const hidden = { personId: member.personId };
  return (
    <div className="flex flex-col items-start gap-3">
      <details className="w-full max-w-xl">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold underline">
          {t("T-2379")} · {member.name}
        </summary>
        <MacroForm
          context={context}
          operation="set-areas"
          hidden={hidden}
          className="mt-3 flex flex-col gap-3"
        >
          <Areas slug={context.slug} selected={member.areas} />
          <AdminSubmitButton className="boton-secundario self-start" type="submit">
            {t("T-2380")}
          </AdminSubmitButton>
        </MacroForm>
      </details>
      <details className="w-full max-w-xl">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold underline">
          {t("T-2360")} · {member.name}
        </summary>
        <MacroForm
          context={context}
          operation="evaluate"
          hidden={hidden}
          className="mt-4 flex flex-col gap-3"
        >
          <SelectField
            id={`evaluation-${member.personId}`}
            label={t("T-2360")}
            name="evaluation"
            defaultValue={member.evaluation === "PENDING" ? "" : member.evaluation}
            required
            blank="—"
            options={(["GOOD", "INSUFFICIENT"] as const).map((value) => ({
              value,
              label: evaluationLabel(value),
            }))}
          />
          <TextAreaField
            id={`note-${member.personId}`}
            label={t("T-2361")}
            name="note"
            rows={3}
            maxLength={1000}
            defaultValue={member.note ?? ""}
          />
          <AdminSubmitButton className="boton-primario self-start" type="submit">
            {t("T-2362")}
          </AdminSubmitButton>
        </MacroForm>
      </details>
      <MacroForm context={context} operation="remove-member" hidden={hidden}>
        <AdminSubmitButton
          className="min-h-11 min-w-11 text-sm underline"
          type="submit"
          aria-label={`${removeLabel} · ${member.name}`}
        >
          {removeLabel}
        </AdminSubmitButton>
      </MacroForm>
    </div>
  );
}

function MemberItem({
  context,
  member,
  closed,
}: {
  context: MacroContext;
  member: Member;
  closed: boolean;
}) {
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link className="font-semibold underline" href={`/admin/personas/${member.personId}`}>
          {member.name}
        </Link>
        <EvaluationBadge evaluation={member.evaluation} />
      </div>
      <p className="text-sm text-tinta-suave">{member.committees.join(" · ")}</p>
      <p className="text-sm font-semibold">
        {member.areas.length ? member.areas.map(teamAreaLabel).join(" · ") : t("T-2391")}
      </p>
      {member.evaluatedAt ? (
        <p className="text-sm text-tinta-suave">
          {evaluatedBy(member.evaluatedByName, member.evaluatedAt)}
        </p>
      ) : null}
      {member.note ? <p className="max-w-prose text-sm">{member.note}</p> : null}
      {!closed ? <MemberActions context={context} member={member} /> : null}
    </li>
  );
}

function AddMemberForm({ context, members }: { context: MacroContext; members: MemberRef[] }) {
  const addLabel = tList("T-748")[0];
  return (
    <MacroForm context={context} operation="add-member" className="flex max-w-xl flex-col gap-3">
      <MemberSelect members={members} name="personId" label={addLabel} />
      <Areas slug={context.slug} />
      {context.area !== "gap" ? <p className="text-sm text-tinta-suave">{t("T-2378")}</p> : null}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 font-semibold">
        <input type="checkbox" name="credit" className="size-5 shrink-0 accent-oe-navy" />
        {t("T-2381")}
      </label>
      <p className="text-sm text-tinta-suave">{t("T-2382")}</p>
      <AdminSubmitButton className="boton-secundario self-start" type="submit">
        {addLabel}
      </AdminSubmitButton>
    </MacroForm>
  );
}

function ConfigureForm({
  context,
  detail,
  members,
  editions,
}: {
  context: MacroContext;
  detail: Detail;
  members: MemberRef[];
  editions: Edition[];
}) {
  const gap = context.area === "gap";
  return (
    <MacroForm context={context} operation="configure" className="flex max-w-xl flex-col gap-4">
      <MemberSelect
        members={members}
        name="leaderPersonId"
        label={t(gap ? "T-2389" : "T-2364")}
        optional
        selected={detail.group.leaderPersonId ?? ""}
      />
      <SelectField
        id="evaluatorIds"
        label={t("T-2365")}
        name="evaluatorIds"
        multiple
        size={6}
        defaultValue={detail.evaluators.map((row) => row.personId)}
        options={memberOptions(members)}
      />
      <SelectField
        id="groupEditionId"
        label={t(gap ? "T-2390" : "T-2366")}
        name="groupEditionId"
        defaultValue={detail.group.editionId ?? ""}
        blank={t("T-2367")}
        options={namedOptions(editions)}
      />
      <AdminSubmitButton className="boton-primario self-start" type="submit">
        {t("T-2363")}
      </AdminSubmitButton>
    </MacroForm>
  );
}

type TeamProps = {
  context: MacroContext;
  detail: Detail;
  members: MemberRef[];
  editions: Edition[];
  closed: boolean;
};

/** Quién lidera y quién evalúa el equipo: el formulario, o solo los nombres si ya se cerró. */
function Responsibles({ context, detail, members, editions, closed }: TeamProps) {
  const gap = context.area === "gap";
  return (
    <section aria-labelledby="responsables" className="flex flex-col gap-4">
      <h2 id="responsables" className="text-display-md">
        {t(gap ? "T-2388" : "T-2358")}
      </h2>
      {closed ? (
        <>
          <p>
            {t(gap ? "T-2389" : "T-2364")}: {detail.leaderName || t("T-2357")}
          </p>
          <p>
            {t("T-2365")}: {detail.evaluators.map((row) => row.name).join(" · ") || t("T-2357")}
          </p>
        </>
      ) : (
        <ConfigureForm context={context} detail={detail} members={members} editions={editions} />
      )}
      <Link
        href={`/admin/permanencia/grupos/${detail.group.id}`}
        className="self-start text-sm underline"
      >
        {tList("T-747")[2]}
      </Link>
    </section>
  );
}

export function Team({
  context,
  detail,
  members,
  editions,
  closed,
}: Omit<TeamProps, "detail"> & { detail: Detail | null }) {
  const gap = context.area === "gap";
  if (!detail) return <MissingGroup context={context} gap={gap} closed={closed} />;
  const live = detail.members.filter((row) => !row.leftAt);
  const former = detail.members.filter((row) => row.leftAt);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="max-w-prose text-tinta-suave">{t(gap ? "T-2387" : "T-2359")}</p>
        <p className="font-semibold">
          {t("T-2370", {
            n: live.length,
            m: live.filter((row) => row.evaluation === "PENDING").length,
          })}
        </p>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-2393")}</p>
      </div>
      {live.length ? (
        <ul className="m-0 list-none divide-y divide-borde border-y border-borde p-0">
          {live.map((member) => (
            <MemberItem key={member.personId} context={context} member={member} closed={closed} />
          ))}
        </ul>
      ) : (
        <p className="text-tinta-suave">{t("T-844")}</p>
      )}
      {!closed ? (
        <AddMemberForm
          context={context}
          members={members.filter(
            (member) => !live.some((row) => row.personId === member.personId),
          )}
        />
      ) : null}
      <Responsibles
        context={context}
        detail={detail}
        members={members}
        editions={editions}
        closed={closed}
      />
      {former.length ? (
        <details>
          <summary className="cursor-pointer font-semibold">
            {t("T-2369")} · {former.length}
          </summary>
          <ul className="mt-3 space-y-2">
            {former.map((member) => (
              <li key={member.personId}>
                {member.name} · {evaluationLabel(member.evaluation)}
                {member.note ? ` · ${member.note}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
