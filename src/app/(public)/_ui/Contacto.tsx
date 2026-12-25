import { tList } from "@/shared/copy";

/** El contacto de la OE que ya se puede publicar; «redes» está por confirmar (T-013). */
export const contactos = () => tList("T-013").filter((item) => item !== "redes");

/** Un contacto: el correo va enlazado. */
export function Contacto({ valor }: { valor: string }) {
  return valor.includes("@") ? <a href={`mailto:${valor}`}>{valor}</a> : valor;
}
