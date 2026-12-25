import type { spaceCatalogFor } from "@/modules/inventory";
import { tList } from "@/shared/copy";
import { addSpaceAction, setSpaceAction } from "../actions";

export type Catalog = Awaited<ReturnType<typeof spaceCatalogFor>>;

/** Lo que administra quien lleva el catálogo: agregar un espacio, retirarlo o volver a ofrecerlo. */
export function SpaceCatalog({ spaces }: { spaces: Catalog["spaces"] }) {
  const [, spaceName, addSpace, retireSpace, restoreSpace, available, retired] = tList("T-5196");
  return (
    <>
      <form action={addSpaceAction} className="flex flex-wrap items-end gap-3">
        <label>
          {spaceName}
          <input className="campo block" name="name" required minLength={2} maxLength={120} />
        </label>
        <button className="boton-secundario" type="submit">
          {addSpace}
        </button>
      </form>
      {spaces.map((space) => (
        <form
          id={space.id}
          action={setSpaceAction}
          className="flex flex-wrap items-center gap-3"
          key={space.id}
        >
          <span>
            {space.name} · {space.active ? available : retired}
          </span>
          <input type="hidden" name="id" value={space.id} />
          <input type="hidden" name="active" value={space.active ? "0" : "1"} />
          <button className="boton-secundario" type="submit">
            {space.active ? retireSpace : restoreSpace}
          </button>
        </form>
      ))}
    </>
  );
}
