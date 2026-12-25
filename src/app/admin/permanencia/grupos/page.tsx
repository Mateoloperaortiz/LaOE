import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { resolveTerm } from "@/app/admin/_kit/terms";
import { requireAdminActor } from "@/modules/identity";
import { workGroupsResource } from "@/modules/permanence/admin";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { DoneNotice } from "@/shared/ui/Notice";
import { ResourcePage } from "../../_kit/ResourcePage";
import { seedWorkCommitteesAction } from "./actions";

// Grupos de trabajo por el kit (ADR-036 regla 6) más la siembra de los comités de trabajo del término.

export const metadata: Metadata = { title: workGroupsResource.names.plural };

export default async function Page({ searchParams }: PageProps<"/admin/permanencia/grupos">) {
  await requireAdminActor("/admin/permanencia/grupos");
  const search = await searchParams;
  const { terms, term } = await resolveTerm(search.termId);
  const sembrados = single(search.sembrados);
  const termino = single(search.termino);
  const [, sembrar] = tList("T-746");
  return (
    <div className="flex flex-col gap-8">
      <ResourcePage resource={workGroupsResource} searchParams={search} />
      {term ? (
        <section className="flex flex-wrap items-center gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
          <DoneNotice look="box">
            {sembrados ? t("T-756", { n: sembrados, término: termino }) : null}
          </DoneNotice>
          <ActionForm action={seedWorkCommitteesAction} className="flex items-center gap-2">
            <AdminFormBody>
              <input type="hidden" name="termId" value={term.id} />
              <AdminSubmitButton
                type="submit"
                className="boton-secundario min-h-9 px-3 py-1 text-sm"
              >
                {sembrar} · {term.code}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
