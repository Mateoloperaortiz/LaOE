import type { GhReviewRubric } from "@/modules/people";
import { t } from "@/shared/copy/client";

// Lista cerrada. Incluso si el llamador pasa un registro completo, de sus campos solo viajan booleanos.
export type GhReviewFields =
  | {
      kind: "SANCTION";
      cause: boolean;
      reference: boolean;
      occurredOn: boolean;
      committee: boolean;
    }
  | { kind: "CANDIDACY"; role: boolean; term: boolean; committee: boolean };

export function reviewPacket(
  fields: GhReviewFields,
  criteria: GhReviewRubric["criteria"],
  answers: FormData,
  code: string,
) {
  const available =
    fields.kind === "SANCTION"
      ? { causa: !!fields.cause, referencia: !!fields.reference, fecha: !!fields.occurredOn }
      : { cargo: !!fields.role, semestre: !!fields.term };
  const states = [t("T-5773"), t("T-5774"), t("T-5775"), t("T-5776")];
  const items = criteria.map((criterion, i) => {
    const key = `C${i + 1}`;
    const evidence = states.find((s) => s === answers.get(key));
    if (!evidence) throw new Error("Missing evidence");
    return { codigo: key, criterio: criterion, respaldo: evidence };
  });
  return [
    t("T-5793"),
    t("T-5794"),
    JSON.stringify(
      {
        codigo: code,
        tipo: fields.kind === "SANCTION" ? "falta" : "postulacion",
        camposPresentes: { comite: !!fields.committee, ...available },
        rubrica: items,
      },
      null,
      2,
    ),
  ].join("\n\n");
}

type Reply = {
  resumen: string;
  recomendacion: "APROBAR" | "NO_APROBAR" | "ACLARAR";
  fundamento: string;
};

// La respuesta es texto de terceros. No es una acción, ni una decisión, ni contenido HTML.
export function readReviewReply(raw: string, code: string): Reply | null {
  if (raw.length > 4096) return null;
  try {
    const value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"));
    if (!value || value.codigo !== code || Object.keys(value).length !== 4) return null;
    const { resumen, recomendacion, fundamento } = value;
    if (
      typeof resumen !== "string" ||
      !resumen.trim() ||
      resumen.length > 600 ||
      typeof fundamento !== "string" ||
      !fundamento.trim() ||
      fundamento.length > 1200 ||
      !["APROBAR", "NO_APROBAR", "ACLARAR"].includes(recomendacion)
    )
      return null;
    return { resumen, recomendacion, fundamento };
  } catch {
    return null;
  }
}
