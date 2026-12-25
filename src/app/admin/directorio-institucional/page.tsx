import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { holdsPresidency } from "@/app/_authz/seats";
import { listReadyPublicMedia } from "@/modules/content";
import { listInstitutionalDirectory } from "@/modules/crm";
import { tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Button } from "@/shared/ui/Button";
import { Field, TextInput } from "@/shared/ui/Field";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { EmptyState } from "@/shared/ui/States";
import { ResultBanner } from "../_kit/ResultBanner";
import { UnitSection } from "./_ui/UnitSection";
import { createUnitAction } from "./actions";

// El directorio institucional, del lado de la Presidencia (ADR-197): crea dependencias, suma a su
// gente con su cargo y decide qué se publica. El correo solo sirve para no duplicar a la persona en
// el CRM: no se publica. La foto sale de la mediateca y exige la autorización de la persona.

const [pageTitle] = tList("T-5142");
export const metadata: Metadata = { title: pageTitle };

export default async function Page({ searchParams }: PageProps<"/admin/directorio-institucional">) {
  const roles = await requireAdminAreaRoles("/admin/directorio-institucional");
  if (!holdsPresidency(roles)) redirect("/admin");
  const query = await searchParams;
  const [units, media] = await Promise.all([
    listInstitutionalDirectory({ publishedOnly: false }),
    listReadyPublicMedia(),
  ]);
  const [heading, intro, newUnit, unitName, createUnit, seeInMyOe] = tList("T-5142");

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={heading} description={intro} />
      <p className="text-sm">
        <Link href="/app/directorio-institucional">{seeInMyOe}</Link>
      </p>
      <ResultBanner query={query} />
      <form action={createUnitAction} className="flex max-w-xl flex-wrap items-end gap-3">
        <h2 className="w-full text-display-md">{newUnit}</h2>
        <Field id="unidad-nombre" label={unitName}>
          <TextInput id="unidad-nombre" name="name" required minLength={2} maxLength={120} />
        </Field>
        <Button type="submit" variant="secundaria" area="operacion">
          {createUnit}
        </Button>
      </form>
      {units.length === 0 ? <EmptyState title={tList("T-5145")[7]} /> : null}
      {units.map((unit) => (
        <UnitSection key={unit.id} unit={unit} media={media} />
      ))}
    </div>
  );
}
