import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { t } from "@/shared/copy";
import { SurveyScreen } from "../../encuesta/[token]/SurveyScreen";

// La encuesta de una ocasión abierta por su id con la sesión (ADR-174): la misma de `/app/encuesta/<token>`,
// para llegar desde «Te toca». Solo la invitación de quien tiene la sesión; la respuesta va sin persona.

export const metadata: Metadata = { title: t("T-1161"), robots: { index: false } };

export default async function EncuestaPorIdPage({ params }: PageProps<"/app/encuestas/[id]">) {
  const { id } = await params;
  const actor = await requireActor(`/app/encuestas/${id}`);
  return <SurveyScreen actor={actor} target={{ invite: id }} />;
}
