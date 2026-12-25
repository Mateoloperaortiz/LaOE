import { VibrateOnce } from "@/shared/ui/VibrarUnaVez";
import { SelloOE } from "./SelloOE";

// Momento de marca (ADR-160): el sello «¡OE OE OE!» grande que cierra un éxito de la persona —la
// asistencia registrada, el reto aprobado, la insignia nueva—, con una entrada breve y una
// vibración que salen solo sin movimiento reducido.

type Props = {
  /** Identifica el momento: vibra una sola vez por cada uno. */
  momentKey: string;
  size?: "md" | "lg";
};

export function MomentoExito({ momentKey, size = "lg" }: Props) {
  return (
    <div className="py-2">
      <SelloOE size={size} />
      <VibrateOnce momentKey={momentKey} />
    </div>
  );
}
