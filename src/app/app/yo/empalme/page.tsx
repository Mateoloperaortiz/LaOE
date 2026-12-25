import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { listHandoverDocsFor } from "@/modules/people";
import { myEditionHandovers } from "@/modules/permanence";
import { t, tList } from "@/shared/copy";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { CommitteeHandover } from "./_ui/CommitteeHandover";
import { EditionHandover } from "./_ui/EditionHandover";

// «Tu empalme» (ADR-172): el documento de cada cargo que la persona tiene o va a tener. Quien tiene el
// cargo este semestre lo edita y lo verifica; quien lo recibe el siguiente lo lee.

export const metadata: Metadata = { title: tList("T-4954")[0] };

export default async function EmpalmePage({ searchParams }: PageProps<"/app/yo/empalme">) {
  const actor = await requireActor("/app/yo/empalme");
  const search = await searchParams;
  const [docs, macro] = await Promise.all([
    listHandoverDocsFor(actor.personId),
    myEditionHandovers(actor.personId),
  ]);
  const [macroTitulo, , , , entregado] = tList("T-5139");
  const [titulo, intro, vacio] = tList("T-4954");
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="titulo-pantalla">{titulo}</h1>
        <p className="text-secundario text-tinta-secundaria">{intro}</p>
      </header>
      <DoneNotice>{single(search.guardado) === "1" ? t("T-259") : null}</DoneNotice>
      <DoneNotice>{single(search.entregado) === "1" ? entregado : null}</DoneNotice>
      <ErrorNotice>{single(search.error)}</ErrorNotice>
      {docs.length === 0 && macro.length === 0 ? (
        <p className="text-tinta-secundaria">{vacio}</p>
      ) : null}
      {docs.map((doc) => (
        <CommitteeHandover key={`${doc.committeeId}-${doc.roleCode}`} doc={doc} />
      ))}
      {macro.length > 0 ? (
        <section aria-labelledby="empalme-macro" className="flex flex-col gap-4">
          <h2 id="empalme-macro" className="titulo-seccion">
            {macroTitulo}
          </h2>
          {macro.map((item) => (
            <EditionHandover key={`${item.editionId}-${item.roleCode}`} handover={item} />
          ))}
        </section>
      ) : null}
    </div>
  );
}
