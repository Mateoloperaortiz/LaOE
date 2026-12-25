import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireGroupOperator } from "@/app/_authz/group";
import { single } from "@/app/_lib/search";
import { GroupKindBadge } from "@/app/admin/permanencia/_ui/groups";
import { searchMembersByName } from "@/modules/people";
import { getGroupDetail } from "@/modules/permanence";
import { GroupImporter } from "@/modules/permanence/components/GroupImporter";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
import { LabeledControl } from "@/shared/ui/LabeledField";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { EvaluatorsSection } from "./_ui/Evaluators";
import { Candidates, MembersTable } from "./_ui/Members";
import { importAction } from "./actions";
import { addMemberNotice } from "./add-member-notice";

// Detalle de un grupo de trabajo (ADR-036): miembros por nombre o por CSV, evaluadores (solo ADMIN)
// y el estado de cada evaluación. El líder del grupo lo opera sin ver correos.

export async function generateMetadata({
  params,
}: PageProps<"/admin/permanencia/grupos/[id]">): Promise<Metadata> {
  const { id } = await params;
  const detail = await getGroupDetail(id);
  return { title: detail?.group.name ?? tList("T-742")[1] };
}

export default async function WorkGroupPage({
  params,
  searchParams,
}: PageProps<"/admin/permanencia/grupos/[id]">) {
  const { id } = await params;
  const base = `/admin/permanencia/grupos/${id}`;
  const { isAdmin } = await requireGroupOperator(id, base);
  const detail = await getGroupDetail(id);
  if (!detail) {
    notFound();
  }
  const { group } = detail;
  const search = await searchParams;
  const q = single(search.q).trim();
  const candidates = q ? await searchMembersByName(q) : [];
  const saved = single(search.guardado) === "1" ? t("T-259") : null;
  const live = detail.members.filter((member) => member.leftAt === null);
  const [membersTitle, , importTitle] = tList("T-747");
  const [add, , , load, confirm] = tList("T-748");
  const [added, already, inactive, unknown] = tList("T-846");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <GroupKindBadge kind={group.kind} />
          {group.code ? <Insignia background="paper">{group.code}</Insignia> : null}
        </div>
        <h1 className="text-display-lg">{group.name}</h1>
        <p className="text-tinta-suave">
          {tList("T-744")[3]}: {detail.leaderName || t("T-757")}
        </p>
        <DoneNotice look="box">{addMemberNotice(single(search.alta)) || saved}</DoneNotice>
        <ErrorNotice>{single(search.error)}</ErrorNotice>
        <div className="flex flex-wrap gap-4">
          {isAdmin ? (
            <Link href="/admin/permanencia/grupos" className="underline">
              {tList("T-742")[0]}
            </Link>
          ) : null}
          <Link href={`/admin/convocatorias?groupId=${id}`} className="underline">
            {t("T-1030")}
          </Link>
        </div>
      </header>

      <section aria-labelledby="miembros" className="flex flex-col gap-4">
        <h2 id="miembros" className="text-display-md">
          {membersTitle} · {live.length}
        </h2>
        <MembersTable groupId={id} members={live} />
        <ActionForm key={q} action={base} method="get" className="flex flex-wrap items-end gap-2">
          <LabeledControl id="q" label={add}>
            <input
              id="q"
              name="q"
              defaultValue={q}
              placeholder={t("T-599")}
              className={inputClass}
            />
          </LabeledControl>
          <AdminSubmitButton type="submit" className="boton-secundario min-h-10 px-4 py-2 text-sm">
            {t("T-250")}
          </AdminSubmitButton>
        </ActionForm>
        <Candidates groupId={id} q={q} members={live} candidates={candidates} />
      </section>

      <EvaluatorsSection groupId={id} evaluators={detail.evaluators} editable={isAdmin} />

      <section aria-labelledby="importar" className="flex flex-col gap-3">
        <h2 id="importar" className="text-display-md">
          {importTitle}
        </h2>
        <GroupImporter
          groupId={id}
          action={importAction}
          labels={{
            help: t("T-753"),
            load,
            confirm,
            summary: t("T-754"),
            outcomes: { ADD: added, ALREADY: already, INACTIVE: inactive, UNKNOWN: unknown },
            applied: t("T-845"),
          }}
        />
      </section>
    </div>
  );
}
