import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireEvaluator } from "@/app/_authz/group";
import { single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { evaluationWindow, listEvaluationTray, loadPermanenceConfig } from "@/modules/permanence";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { inputClass } from "@/shared/ui/field-class";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { EvaluationBadge, evaluatedBy, GroupKindBadge } from "../_ui/groups";
import { evaluateAction } from "./actions";

// Bandeja de evaluaciones (12-permanencia, "Lo que ve el director de GH"): los grupos que evalúa el
// actor (todos para ADMIN) con sus miembros; los botones de T-167 dentro de la ventana.

export const metadata: Metadata = { title: t("T-761") };

export default async function EvaluacionesPage({
  searchParams,
}: PageProps<"/admin/permanencia/evaluaciones">) {
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  if (!term) return <NoTerms title={t("T-761")} />;
  const base = `/admin/permanencia/evaluaciones?termId=${term.id}`;
  const { isAdmin, groupIds } = await requireEvaluator(term.id, base);
  const [config, groups] = await Promise.all([
    loadPermanenceConfig(),
    listEvaluationTray(term.id, groupIds),
  ]);
  const window = evaluationWindow(term, config, new Date());
  const canEvaluate = isAdmin || window.open;
  const error = single(search.error);
  const pending = groups.reduce((acc, group) => acc + group.pending, 0);
  const opensOn = formatDate(new Date(`${window.opensOn}T12:00:00Z`));

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-761")}</h1>
          <p className="max-w-prose text-tinta-suave">{t("T-762")}</p>
          <p className="font-semibold">
            {window.open
              ? t("T-764", { n: pending })
              : t("T-763", { término: term.code, fecha: opensOn })}
          </p>
          <DoneNotice look="box">{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
          <ErrorNotice>{error === "T-260" ? t("T-260") : error}</ErrorNotice>
        </div>
        {isAdmin ? (
          <TermFilter
            action="/admin/permanencia/evaluaciones"
            label={tList("T-570")[0]}
            term={term}
            terms={terms}
          />
        ) : null}
      </header>

      {groups.length === 0 ? (
        <p className="text-tinta-suave">{t("T-765")}</p>
      ) : (
        groups.map((group) => (
          <section
            key={group.id}
            aria-label={group.name}
            className="flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-display-md">{group.name}</h2>
              <GroupKindBadge kind={group.kind} />
              {group.pending > 0 ? <Insignia fondo="naranja">{group.pending}</Insignia> : null}
            </div>
            {group.members.length === 0 ? (
              <p className="text-tinta-suave">{t("T-844")}</p>
            ) : (
              <ul className="flex list-none flex-col gap-3 p-0">
                {group.members.map((member) => (
                  <EvaluatedMember key={member.personId} member={member}>
                    {canEvaluate ? (
                      <EvaluationForm groupId={group.id} termId={term.id} member={member} />
                    ) : null}
                  </EvaluatedMember>
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </div>
  );
}

type Member = Awaited<ReturnType<typeof listEvaluationTray>>[number]["members"][number];

function EvaluatedMember({ member, children }: { member: Member; children: ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 border-b border-borde py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{member.name}</span>
        <EvaluationBadge evaluation={member.evaluation} />
      </div>
      {member.evaluatedAt ? (
        <p className="text-sm text-tinta-suave">
          {evaluatedBy(member.evaluatedByName, member.evaluatedAt)}
          {member.note ? ` · ${member.note}` : ""}
        </p>
      ) : null}
      {children}
    </li>
  );
}

function EvaluationForm({
  groupId,
  termId,
  member,
}: {
  groupId: string;
  termId: string;
  member: Member;
}) {
  const [good, insufficient] = tList("T-167");
  const noteId = `nota-${groupId}-${member.personId}`;
  return (
    <ActionForm action={evaluateAction} className="flex flex-wrap items-end gap-2">
      <AdminFormBody>
        <input type="hidden" name="groupId" value={groupId} />
        <input type="hidden" name="termId" value={termId} />
        <input type="hidden" name="personId" value={member.personId} />
        <div className="flex min-w-0 basis-full flex-col gap-1 sm:flex-1 sm:basis-auto">
          <label htmlFor={noteId} className="eyebrow text-xs">
            {t("T-769")}
          </label>
          <input id={noteId} name="note" defaultValue={member.note ?? ""} className={inputClass} />
        </div>
        <AdminSubmitButton
          type="submit"
          name="evaluation"
          value="GOOD"
          className="boton-calido min-h-10 px-4 py-2 text-sm"
        >
          {good}
        </AdminSubmitButton>
        <AdminSubmitButton
          type="submit"
          name="evaluation"
          value="INSUFFICIENT"
          className="boton-secundario min-h-10 px-4 py-2 text-sm"
        >
          {insufficient}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}
