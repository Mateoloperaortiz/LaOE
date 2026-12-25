import {
  ASSEMBLY_KINDS,
  type listAssemblyRepresentation,
  type listTermAssemblies,
} from "@/modules/participation";
import { occasionStatusCell } from "@/modules/participation/admin";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { recomputeRepresentationAction } from "../actions";

type Assembly = Awaited<ReturnType<typeof listTermAssemblies>>[number];
type Representation = Awaited<ReturnType<typeof listAssemblyRepresentation>>;

function AssemblyCard({
  assembly,
  termId,
  representation,
}: {
  assembly: Assembly;
  termId: string;
  representation: Representation;
}) {
  const kindLabels = tLabels("T-546", ASSEMBLY_KINDS);
  const status = occasionStatusCell(assembly.status);
  const { represented = 0, total = 0 } = representation.get(assembly.id) ?? {};
  return (
    <li className="flex flex-col gap-2 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
      <span className="flex flex-wrap gap-2">
        <Insignia background="naranja">
          {kindLabels[assembly.assemblyKind ?? "ORDINARY"] ?? ""}
        </Insignia>
        <Insignia background={status.badge}>{status.text}</Insignia>
      </span>
      <Link href={`/admin/ocasiones/${assembly.id}`} className="text-display-md">
        {assembly.title}
      </Link>
      <span className="text-sm text-tinta-suave">{formatDateTime(assembly.startsAt)}</span>
      {assembly.status === "CLOSED" ? (
        <ActionForm
          action={recomputeRepresentationAction}
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          <HiddenFields values={{ occasionId: assembly.id, termId }} />
          <span className="text-tinta-suave">{t("T-2252", { n: represented, m: total })}</span>
          <AdminSubmitButton type="submit" className="boton-secundario min-h-8 px-3 py-1 text-xs">
            {t("T-2254")}
          </AdminSubmitButton>
        </ActionForm>
      ) : null}
    </li>
  );
}

/** Las asambleas del término; la cerrada deja recalcular la representación por comité (ADR-060). */
export function AssemblyCards({
  assemblies,
  termId,
  representation,
}: {
  assemblies: Assembly[];
  termId: string;
  representation: Representation;
}) {
  return (
    <section aria-label={tList("T-565")[0]} className="flex flex-col gap-3">
      {assemblies.length === 0 ? (
        <p className="text-tinta-suave">{t("T-643")}</p>
      ) : (
        <ul className="grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {assemblies.map((item) => (
            <AssemblyCard
              key={item.id}
              assembly={item}
              termId={termId}
              representation={representation}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
