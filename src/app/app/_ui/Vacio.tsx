import { Elemento, type ElementoTipo } from "@/shared/brand";

type Props = {
  texto: string;
  elemento?: ElementoTipo;
  color?: string;
};

// Estado vacío de Mi OE: un elemento gráfico de la marca y el texto del código T-… correspondiente.
export function Vacio({ texto, elemento = "destello", color = "text-accion" }: Props) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-relleno p-4">
      <Elemento tipo={elemento} className={`size-7 shrink-0 ${color}`} />
      <p className="text-base text-tinta">{texto}</p>
    </div>
  );
}
