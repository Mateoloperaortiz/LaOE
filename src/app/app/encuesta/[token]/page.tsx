import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { getSurveyInviteForActor } from "@/modules/participation";
import { t } from "@/shared/copy";
import { SurveyScreen } from "./SurveyScreen";

// Encuesta anónima de una ocasión cerrada (ADR-038): la URL del push T-191. Solo el asistente
// invitado, una vez y dentro de la ventana; las respuestas se guardan sin persona.

export const metadata: Metadata = { title: t("T-1161"), robots: { index: false } };

export default async function EncuestaPage({ params }: PageProps<"/app/encuesta/[token]">) {
  const { token } = await params;
  const actor = await requireActor(`/app/encuesta/${token}`);
  const invite =
    actor.membershipStatus === "ON_LEAVE"
      ? null
      : await getSurveyInviteForActor(actor.personId, token);
  return <SurveyScreen invite={invite} target={{ token }} />;
}
