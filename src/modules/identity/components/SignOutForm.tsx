"use client";

import type { ReactNode } from "react";
import { signOutAction } from "@/modules/identity/actions";
import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { readPushEndpoint } from "@/shared/ui/push-endpoint";
import { useGuardedActionState } from "@/shared/ui/use-guarded-action-state";

// Cerrar sesión retira el dispositivo (ADR-118): el navegador le dice a la casa cuál es su
// suscripción push y no la suelta, para que entrar la vuelva a registrar sin gesto. Es la única
// salida: los tres «Cerrar sesión» pasan por acá. Si el pedido no llega a la casa, el formulario
// sigue montado para reintentar.
export function SignOutForm({ children }: { children: ReactNode }) {
  const [failure, signOut] = useGuardedActionState<string, FormData>(
    async () => {
      await signOutAction(await readPushEndpoint());
      return "";
    },
    "",
    () => t("T-3263"),
  );
  return (
    <ActionForm action={signOut}>
      {children}
      {failure ? (
        <p role="alert" className="mt-2 max-w-xs text-sm font-semibold">
          {failure}
        </p>
      ) : null}
    </ActionForm>
  );
}
