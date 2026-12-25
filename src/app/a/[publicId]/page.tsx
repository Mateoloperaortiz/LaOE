import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { checkInView, resolveOccasion } from "@/app/_reads/check-in";
import { DeadEnd } from "@/app/_ui/DeadEnd";
import { requireActor } from "@/modules/identity";
import { boosterName } from "@/modules/participation";
import { LogoOE, SuccessMoment } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateRange } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { BoosterField } from "./_ui/BoosterField";
import { CodeField } from "./_ui/CodeField";
import { PartialExcuse } from "./_ui/PartialExcuse";
import { checkInAction } from "./actions";

// Check-in por QR (ADR-006, ADR-035).

export const metadata: Metadata = { title: t("T-558"), robots: { index: false } };

export default async function CheckInPage({ params, searchParams }: PageProps<"/a/[publicId]">) {
  const { publicId } = await params;
  const search = await searchParams;
  const code = single(search.c);
  const query = code ? `?c=${encodeURIComponent(code)}` : "";
  const actor = await requireActor(`/a/${publicId}${query}`);
  const occasion = await resolveOccasion(publicId);
  if (occasion && occasion.publicId !== publicId) {
    redirect(`/a/${occasion.publicId}${query}`);
  }
  if (!occasion) {
    return (
      <DeadEnd title={t("T-558")}>
        <p className="text-lg">{t("T-527")}</p>
        <Link href="/app" className="boton-primario">
          {t("T-004")}
        </Link>
      </DeadEnd>
    );
  }

  const checkIn = await checkInView(
    actor,
    occasion,
    single(search.r),
    single(search.b),
    single(search.m),
  );
  const { view } = checkIn;
  const [whenLabel, whereLabel, pointsLabel] = tList("T-528");
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10">
      <Link href="/app" className="self-start text-titulo" aria-label={tList("T-038")[0]}>
        <LogoOE height={72} />
      </Link>
      {/* Una tarjeta de trabajo (ADR-188): el momento de marca es el sello del registro, no el formulario. */}
      <section className="flex flex-col gap-4 rounded-tarjeta border border-superficie-borde bg-superficie p-6 sombra-flota">
        <span className="etiqueta-corta block text-tinta-secundaria">{t("T-534")}</span>
        <h1 className="titulo-pantalla">
          {t("T-090", { "nombre de la actividad": occasion.title })}
        </h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-base">
          <div className="flex gap-2">
            <dt className="shrink-0 font-semibold">{whenLabel}</dt>
            <dd>{formatDateRange(occasion.startsAt, occasion.endsAt)}</dd>
          </div>
          {occasion.location ? (
            <div className="flex gap-2">
              <dt className="shrink-0 font-semibold">{whereLabel}</dt>
              <dd>{occasion.location}</dd>
            </div>
          ) : null}
          <div className="flex gap-2">
            <dt className="shrink-0 font-semibold">{pointsLabel}</dt>
            <dd>{checkIn.pointsText}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-col items-start gap-4" aria-live="polite">
          {actor.membershipStatus === "ON_LEAVE" ? (
            <p className="max-w-prose text-xl font-semibold">{t("T-2041")}</p>
          ) : view.kind === "message" ? (
            <>
              <p
                className="max-w-prose text-xl font-semibold"
                data-resultado={checkIn.result ?? "estado"}
              >
                {view.text}
              </p>
              <PartialExcuse checkIn={checkIn} />
              {checkIn.applied ? (
                <p className="text-base font-semibold">
                  {t("T-2462", { booster: boosterName(checkIn.applied.kind) })}
                </p>
              ) : null}
              {view.success && view.points ? (
                <SuccessMoment momentKey={`asistencia:${occasion.id}`} />
              ) : null}
              {view.success ? (
                <Link href="/app/gh-points" className="boton-secundario">
                  {t("T-531")}
                </Link>
              ) : (
                <Link href="/app" className="boton-secundario">
                  {t("T-004")}
                </Link>
              )}
            </>
          ) : (
            <ActionForm action={checkInAction} className="flex w-full max-w-sm flex-col gap-4">
              <input type="hidden" name="publicId" value={occasion.publicId} />
              {view.needsCode ? <CodeField code={code} error={view.codeError} /> : null}
              {checkIn.selectable.length > 0 ? (
                <BoosterField checkIn={checkIn} error={view.boosterError} />
              ) : null}
              <button type="submit" className="boton-calido self-start">
                {t("T-091")}
              </button>
            </ActionForm>
          )}
        </div>
      </section>
    </main>
  );
}
