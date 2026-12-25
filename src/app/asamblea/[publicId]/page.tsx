import { notFound, redirect } from "next/navigation";
import { getOccasion } from "@/modules/participation";
import { resolveAlias } from "@/modules/system";
import { isPublicId } from "@/shared/lib/occasion-public-id";

// Alias legado de GHPOINTS (ADR-018, ADR-035): /asamblea/{publicId} resuelve a la ocasión nueva y
// redirige a /a/[publicId]; sin sesión, el proxy pide entrar allá.

export default async function AssemblyAliasPage({ params }: PageProps<"/asamblea/[publicId]">) {
  const { publicId } = await params;
  const alias = isPublicId(publicId) ? await resolveAlias(`/asamblea/${publicId}`) : null;
  const target = alias ? await getOccasion(alias.targetId) : null;
  if (!target) {
    notFound();
  }
  redirect(`/a/${target.publicId}`);
}
