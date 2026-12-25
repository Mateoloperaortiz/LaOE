import { tList } from "@/shared/copy";

/** El contacto de la OE que ya se puede publicar; «redes» está por confirmar (T-013). */
export const publicContacts = () => tList("T-013").filter((item) => item !== "redes");

/** Un contacto: el correo va enlazado. */
export function ContactItem({ value }: { value: string }) {
  return value.includes("@") ? <a href={`mailto:${value}`}>{value}</a> : value;
}
