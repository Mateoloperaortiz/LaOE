import { tList } from "@/shared/copy";

// Estado y audiencia de lo que se publica: páginas, noticias, documentos, eventos y ediciones.

const [draft, published] = tList("T-288");
const [everyone, membersOnly] = tList("T-339");

export const statusOptions = [
  { value: "DRAFT", label: draft },
  { value: "PUBLISHED", label: published },
];

export const audienceOptions = [
  { value: "PUBLIC", label: everyone },
  { value: "MEMBERS", label: membersOnly },
];

export function statusCell(status: "DRAFT" | "PUBLISHED") {
  return status === "PUBLISHED"
    ? { text: published, badge: "azul" as const }
    : { text: draft, badge: "sky" as const };
}

export function audienceCell(audience: "PUBLIC" | "MEMBERS") {
  return audience === "PUBLIC"
    ? { text: everyone, badge: "amarillo" as const }
    : { text: membersOnly, badge: "navy" as const };
}
