import type { SanctionView } from "@/modules/people";
import { Bloque } from "@/shared/admin-kit/AdminFields";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { civilDate } from "../../_ui/civil-date";

/**
 * La ficha solo muestra las sanciones: se registran, avalan y anulan desde «Faltas» y «Avales»
 * (ADR-196). La suspensión usa T-3218, que no afirma que siga; T-2237 le habla a la persona (ADR-116).
 */
export function Sanciones({ sanctions }: { sanctions: SanctionView[] }) {
  const [sancionesTitulo, sinSanciones] = tList("T-2239");
  return (
    <Bloque titulo={sancionesTitulo}>
      <p className="text-sm text-tinta-suave">{t("T-5100")}</p>
      {sanctions.length === 0 ? (
        <p className="text-sm text-tinta-suave">{sinSanciones}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0 text-sm">
          {sanctions.map((item) => (
            <li key={item.id} className="flex flex-wrap items-baseline gap-2">
              <Insignia fondo={item.state === "LIVE" ? "naranja" : "paper"}>
                {item.stateLabel}
              </Insignia>
              <span className="font-semibold">{item.kindLabel}</span>
              <span className="text-tinta-suave">{civilDate(item.occurredOn)}</span>
              <span>· {item.cause}</span>
              {item.reference ? <span className="text-tinta-suave">· {item.reference}</span> : null}
              {item.committeeName ? (
                <span className="text-tinta-suave">· {item.committeeName}</span>
              ) : null}
              {item.suspendedUntil ? (
                <span className="text-tinta-suave">
                  ·{" "}
                  {t("T-3218", {
                    fecha: civilDate(item.suspendedUntil),
                  })}
                </span>
              ) : null}
              {item.revokeReason ? (
                <span className="text-tinta-suave">· {item.revokeReason}</span>
              ) : null}
              {item.decisionNote ? (
                <span className="text-tinta-suave">· {item.decisionNote}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Bloque>
  );
}
