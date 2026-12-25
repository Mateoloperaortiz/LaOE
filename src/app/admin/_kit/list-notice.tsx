/**
 * Lo que pasó o lo que hay que saber, en la franja amarilla de los listados. Es una función y no un
 * componente porque las pruebas buscan el aviso en el árbol de la pantalla.
 */
export function listNotice(text: string | null) {
  return text ? (
    <output className="admin-feedback block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 text-sm font-semibold text-oe-navy">
      {text}
    </output>
  ) : null;
}
