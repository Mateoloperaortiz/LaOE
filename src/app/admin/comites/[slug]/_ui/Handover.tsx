import { listCommitteeHandover } from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";

type Doc = Awaited<ReturnType<typeof listCommitteeHandover>>[number];

/** El estado del empalme del comité (ADR-172): qué cargos tienen documento y si está verificado. */
export async function Handover({ committeeId }: { committeeId: string }) {
  const docs = await listCommitteeHandover(committeeId);
  if (docs.length === 0) return null;
  return (
    <section aria-labelledby="empalme-comite" className="flex flex-col gap-2">
      <h2 id="empalme-comite" className="text-display-md">
        {tList("T-4960")[0]}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {docs.map((doc) => (
          <li key={doc.roleCode} className="flex justify-between gap-3">
            <span className="font-semibold">{doc.roleLabel}</span>
            <span className="text-tinta-secundaria">{docState(doc)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function docState({ hasDoc, verifiedAt }: Doc): string {
  const [, sinDocumento, sinVerificar, verificado] = tList("T-4960");
  if (!hasDoc) return sinDocumento;
  return verifiedAt ? `${verificado} · ${formatDate(verifiedAt)}` : sinVerificar;
}
