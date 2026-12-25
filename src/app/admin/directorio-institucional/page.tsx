import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { single } from "@/app/_lib/search";
import { listReadyPublicMedia } from "@/modules/content";
import { listInstitutionalDirectory } from "@/modules/crm";
import { tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Field, TextInput } from "@/shared/ui/Field";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EmptyState } from "@/shared/ui/States";
import { UnitSection } from "./_ui/UnitSection";
import { createUnitAction } from "./actions";

// El directorio institucional, del lado de la Presidencia (ADR-197): crea dependencias, suma a su
// gente con su cargo y decide qué se publica. El correo solo sirve para no duplicar a la persona en
// el CRM: no se publica. La foto sale de la mediateca y exige la autorización de la persona.

const [titulo] = tList("T-5142");
export const metadata: Metadata = { title: titulo };

export default async function Page({ searchParams }: PageProps<"/admin/directorio-institucional">) {
  const roles = await requireAdminAreaRoles("/admin/directorio-institucional");
  if (!roles.boardSeats.some((item) => item.seat === "PRESIDENT" && item.as === "HOLDER")) {
    redirect("/admin");
  }
  const query = await searchParams;
  const [units, media] = await Promise.all([
    listInstitutionalDirectory({ publishedOnly: false }),
    listReadyPublicMedia(),
  ]);
  const [heading, intro, nuevaUnidad, nombreUnidad, crearUnidad, verEnMiOe] = tList("T-5142");
  const error = single(query.error);

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={heading} description={intro} />
      <p className="text-sm">
        <Link href="/app/directorio-institucional">{verEnMiOe}</Link>
      </p>
      {error ? (
        <Banner tone="error" title={error} />
      ) : single(query.guardado) === "1" ? (
        <Banner tone="exito" title={tList("T-4302")[0]} />
      ) : null}
      <form action={createUnitAction} className="flex max-w-xl flex-wrap items-end gap-3">
        <h2 className="w-full text-display-md">{nuevaUnidad}</h2>
        <Field id="unidad-nombre" label={nombreUnidad}>
          <TextInput id="unidad-nombre" name="name" required minLength={2} maxLength={120} />
        </Field>
        <Button type="submit" variant="secundaria" area="operacion">
          {crearUnidad}
        </Button>
      </form>
      {units.length === 0 ? <EmptyState title={tList("T-5145")[7]} /> : null}
      {units.map((unit) => (
        <UnitSection key={unit.id} unit={unit} media={media} />
      ))}
    </div>
  );
}
