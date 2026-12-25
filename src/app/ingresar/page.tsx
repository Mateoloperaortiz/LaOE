import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor, safeNextPath } from "@/modules/identity";
import { initialLoginState } from "@/modules/identity/actions";
import { LoginForm } from "@/modules/identity/components/LoginForm";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

import { SignIn } from "./_ui/SignIn";

export const metadata: Metadata = { title: t("T-040"), robots: { index: false } };

export default async function IngresarPage({ searchParams }: PageProps<"/ingresar">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await getActor()) {
    redirect(next);
  }
  return (
    <SignIn title={t("T-040")}>
      {next.startsWith("/a/") || next.startsWith("/f/") ? (
        <p className="sign-in-notice">{next.startsWith("/a/") ? t("T-100") : t("T-864")}</p>
      ) : null}
      <p>{t("T-2093")}</p>
      <LoginForm
        initialState={await initialLoginState(next)}
        labels={{
          emailLabel: t("T-042"),
          passwordLabel: t("T-2094"),
          visibility: tList("T-5555"),
          rememberLabel: t("T-047"),
          submitButton: t("T-2095"),
        }}
      />
      <Link href={`/ingresar/codigo?next=${encodeURIComponent(next)}`} className="boton-secundario">
        {t("T-2099")}
      </Link>
      {/* Texto fijo: nunca depende del correo tecleado, para no enumerar el roster (ADR-051). */}
      <p className="sign-in-help">{t("T-2098")}</p>
    </SignIn>
  );
}
