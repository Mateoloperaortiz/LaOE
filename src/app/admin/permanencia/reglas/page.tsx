import type { Metadata } from "next";
import { type SearchParams, single } from "@/app/_lib/search";
import { NoTerms, resolveTerm, TermFilter } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { listCommitteesForSelection } from "@/modules/people";
import {
  deviatesFromNominal,
  listTableViews,
  previewImpact,
  type TableView,
} from "@/modules/permanence";
import { TablaReglas } from "@/modules/permanence/components/TablaReglas";
import { t, tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { FormPanel } from "../_ui/forms";
import { RuleEditorPanel } from "../_ui/RuleEditorPanel";
import { CommitteeTables } from "./_ui/CommitteeTables";
import { ImpactPanel } from "./_ui/ImpactPanel";
import { TableActions } from "./_ui/TableActions";
import { commentTableAction, deleteRuleAction, saveRuleAction } from "./actions";

// Tablas de permanencia (ADR-036): la general de GH y las 27 de comité en una vista, con sumas
// frente al nominal, copia, referencia, comentario, bloqueo y vista previa del impacto.

export const metadata: Metadata = { title: t("T-710") };

function emptyView(termId: string, committeeId: string | null): TableView {
  return {
    termId,
    scope: committeeId ? "COMMITTEE" : "GENERAL",
    committeeId,
    rules: [],
    sums: { veterans: 0, newcomers: 0 },
    lockedAt: null,
    lockedById: null,
    comment: null,
    commentedAt: null,
  };
}

export default async function ReglasPage({ searchParams }: PageProps<"/admin/permanencia/reglas">) {
  await requireAdminActor("/admin/permanencia/reglas");
  const search = await searchParams;
  const [{ terms, term }, committees] = await Promise.all([
    resolveTerm(search.termId),
    listCommitteesForSelection(),
  ]);
  if (!term) return <NoTerms title={t("T-710")} />;
  const views = await listTableViews(term.id);
  const viewOf = (committeeId: string | null) =>
    views.find((item) => item.committeeId === committeeId) ?? emptyView(term.id, committeeId);

  const slug = single(search.comite);
  const committee = committees.find((item) => item.slug === slug) ?? null;
  const view = viewOf(committee?.id ?? null);
  const nominal = committee ? term.permanenceCommitteeNominal : term.permanenceGeneralNominal;
  const base = `/admin/permanencia/reglas?termId=${term.id}${committee ? `&comite=${committee.slug}` : ""}`;
  const fields = {
    termId: term.id,
    committeeId: committee?.id ?? "",
    comite: committee?.slug ?? "",
  };

  const accion = single(search.accion);
  // El editor solo abre un criterio de la tabla que se muestra (ADR-072).
  const editing =
    accion === "editar"
      ? (view.rules.find((rule) => rule.id === single(search.regla)) ?? null)
      : null;
  const impact = accion === "impacto" ? await previewImpact(term.id, view.committeeId) : null;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{t("T-710")}</h1>
          <p className="max-w-prose text-tinta-suave">{t("T-711")}</p>
          <DoneNotice look="box">{doneMessage(search)}</DoneNotice>
          <ErrorNotice>{single(search.error)}</ErrorNotice>
        </div>
        <TermFilter
          action="/admin/permanencia/reglas"
          label={tList("T-570")[0]}
          term={term}
          terms={terms}
        />
      </header>

      <TablaReglas
        titulo={committee ? t("T-121", { comité: committee.name }) : tList("T-712")[0]}
        nominal={nominal}
        sums={view.sums}
        deviates={
          deviatesFromNominal(view.sums.veterans, nominal) ||
          (!committee && deviatesFromNominal(view.sums.newcomers, nominal))
        }
        rules={view.rules}
        lockedAt={view.lockedAt}
        comment={view.comment}
        editHref={(id) => `${base}&accion=editar&regla=${id}`}
        deleteAction={deleteRuleAction}
        deleteHidden={fields}
        acciones={<TableActions view={view} base={base} fields={fields} />}
      />

      <CommitteeTables
        term={term}
        tables={committees.map((item) => ({ committee: item, view: viewOf(item.id) }))}
        selectedId={committee?.id ?? null}
      />

      {accion === "nueva" || editing ? (
        <RuleEditorPanel
          rule={editing}
          action={saveRuleAction}
          hidden={fields}
          committeeScoped={committee !== null}
          closeHref={base}
          error={single(search.error)}
        />
      ) : null}

      {accion === "comentar" && committee ? (
        <FormPanel
          title={tList("T-715")[6]}
          action={commentTableAction}
          fields={fields}
          closeHref={base}
          save={t("T-253")}
        >
          <label htmlFor="comment" className="eyebrow text-xs">
            {t("T-736")}
          </label>
          <textarea
            id="comment"
            name="comment"
            defaultValue={view.comment ?? ""}
            rows={4}
            className={inputClass}
          />
        </FormPanel>
      ) : null}

      {impact ? <ImpactPanel impact={impact} closeHref={base} /> : null}
    </div>
  );
}

function doneMessage(search: SearchParams): string | null {
  if (single(search.guardado) !== "1") return null;
  const loaded = single(search.referencia);
  if (loaded) return t("T-735", { n: loaded });
  const locked = single(search.bloqueadas);
  return locked ? t("T-741", { n: locked }) : t("T-259");
}
