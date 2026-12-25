import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { AccessFrame } from "./_ui/AccessFrame";
import { DeadEnd } from "./_ui/DeadEnd";

export default function NotFound() {
  const [inicio] = tList("T-038");
  const [mensaje, accion] = t("T-2721").split(". ");
  // Fuera de las áreas no hay marco: la pantalla trae el de la capa funcional (ADR-188).
  return (
    <AccessFrame>
      <DeadEnd title={<>{mensaje}.</>}>
        <Link href="/" className="boton-primario">
          {(accion ?? inicio).replace(/\.$/, "")}
        </Link>
      </DeadEnd>
    </AccessFrame>
  );
}
