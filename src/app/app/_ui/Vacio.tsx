import { Elemento, type ElementoKind } from "@/shared/brand";

type Props = {
  text: string;
  element?: ElementoKind;
  color?: string;
};

// Estado vacío de Mi OE: un elemento gráfico de la marca y el texto del código T-… correspondiente.
export function EmptyMessage({ text, element = "destello", color = "text-accion" }: Props) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-relleno p-4">
      <Elemento kind={element} className={`size-7 shrink-0 ${color}`} />
      <p className="text-base text-tinta">{text}</p>
    </div>
  );
}
