"use client";

import type { IssuedCode } from "@/modules/competition";
import { t, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { ErrorNotice } from "@/shared/ui/Notice";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";

// Emisión de los códigos de equipo (ADR-089): la acción los devuelve una sola vez y aquí se arman
// las tarjetas para imprimir. No viajan en una URL ni quedan guardados en el navegador.

/** Los códigos llegan ya con la forma ABCD-EFGH de la tarjeta. */
type State = { codes: IssuedCode[]; error: string | null };

type Props = {
  competitionId: string;
  action: (state: State, form: FormData) => Promise<State>;
  /** La dirección donde apuesta el capitán con este código (ADR-096), impresa en cada tarjeta. */
  hub: string | null;
};

export function TeamCodeCards({ competitionId, action, hub }: Props) {
  const [state, submit, pending] = useGuardedActionState(
    action,
    { codes: [], error: null },
    ({ previous, message }) => ({ ...previous, error: message }),
  );
  const [issueMissing, issueAll] = tList("T-2818");
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2819")}</p>
      <ActionForm action={submit} className="flex flex-wrap gap-3 print:hidden">
        <input type="hidden" name="competitionId" value={competitionId} />
        <button
          type="submit"
          className="boton-secundario"
          name="scope"
          value="missing"
          disabled={pending}
        >
          {pending ? t("T-1501") : issueMissing}
        </button>
        <button
          type="submit"
          className="boton-secundario"
          name="scope"
          value="all"
          disabled={pending}
        >
          {issueAll}
        </button>
      </ActionForm>
      <ErrorNotice look="small">{state.error}</ErrorNotice>
      {state.codes.length > 0 ? (
        <>
          <button
            type="button"
            className="boton-primario self-start print:hidden"
            onClick={() => window.print()}
          >
            {t("T-2821")}
          </button>
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 print:grid-cols-2">
            {state.codes.map((item) => (
              <li
                key={item.teamId}
                className="flex break-inside-avoid flex-col gap-2 rounded-xl border-2 border-dashed border-borde p-4"
              >
                <span className="text-sm font-semibold">
                  {t("T-2820", { n: item.number, nombre: item.name })}
                </span>
                <span className="font-mono text-2xl tracking-widest">{item.code}</span>
                {hub ? <span className="text-sm">{t("T-3039", { direccion: hub })}</span> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
