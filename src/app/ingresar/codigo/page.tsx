import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor, loginUrl, safeNextPath } from "@/modules/identity";
import { initialCodeLoginState } from "@/modules/identity/actions";
import { CodeLoginForm } from "@/modules/identity/components/CodeLoginForm";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

import { SignIn } from "../_ui/SignIn";

export const metadata: Metadata = { title: t("T-5553"), robots: { index: false } };

// Método alterno (ADR-051): el OTP al correo institucional, que Check Point sigue reteniendo.
export default async function IngresarPorCodigoPage({
  searchParams,
}: PageProps<"/ingresar/codigo">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await getActor()) {
    redirect(next);
  }
  return (
    <SignIn title={t("T-5553")}>
      <CodeLoginForm initialState={await initialCodeLoginState(next)} />
      <Link href={loginUrl(next)} className="boton-secundario">
        {t("T-2133")}
      </Link>
    </SignIn>
  );
}
