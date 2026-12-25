import type { Metadata } from "next";
import { AccessPage } from "@/app/_ui/AccessPage";
import { unsubscribeTokenExists } from "@/modules/comms";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { unsubscribeAction } from "./actions";

// Dejar de recibir campañas (ADR-038): página pública que llega desde el pie del correo. El token
// identifica a la persona; confirmar apaga solo las campañas por correo.

export const metadata: Metadata = { title: t("T-1103"), robots: { index: false } };

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export default async function BajaPage({ params, searchParams }: PageProps<"/baja/[token]">) {
  const { token } = await params;
  const search = await searchParams;
  const estado = typeof search.estado === "string" ? search.estado : "";
  const valido =
    TOKEN.test(token) && estado !== "invalido" && (await unsubscribeTokenExists(token));
  return (
    <AccessPage>
      <div className="flex flex-col gap-4">
        <h1 className="text-display-lg">{t("T-1103")}</h1>
        {!valido ? (
          <p className="rounded-xl bg-oe-orange px-4 py-3 font-semibold text-oe-navy">
            {t("T-1107")}
          </p>
        ) : estado === "listo" ? (
          <output className="block rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
            {t("T-1106")}
          </output>
        ) : (
          <ActionForm action={unsubscribeAction} className="flex flex-col gap-4">
            <input type="hidden" name="token" value={token} />
            <p className="max-w-prose">{t("T-1104")}</p>
            <button type="submit" className="boton-primario self-start">
              {t("T-1105")}
            </button>
          </ActionForm>
        )}
      </div>
    </AccessPage>
  );
}
