import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { single } from "@/app/_lib/search";
import { requireActor } from "@/modules/identity";
import { excuseCell } from "@/modules/participation/admin";
import { Elemento, LogoOE, MomentoExito } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateRange } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { checkInAction } from "./actions";
import { checkInView, resolveOccasion } from "./view";

// Check-in por QR (ADR-006, ADR-035 regla 5): con sesión (el proxy redirige sin cookie), un solo botón
// cálido, el código rotativo si la ocasión lo exige y los estados de T-092 a T-100 y T-523 a T-534.

export const metadata: Metadata = { title: t("T-558"), robots: { index: false } };

type Params = { publicId: string };

export default async function CheckInPage({ params, searchParams }: PageProps<"/a/[publicId]">) {
  const { publicId } = (await params) as Params;
  const search = await searchParams;
  const code = single(search.c);
  const actor = await requireActor(`/a/${publicId}${code ? `?c=${encodeURIComponent(code)}` : ""}`);
  const [inicio] = tList("T-038");
  const [cuando, donde, puntosLabel] = tList("T-528");

  const row = await resolveOccasion(publicId);
  if (row && row.publicId !== publicId) {
    redirect(`/a/${row.publicId}${code ? `?c=${encodeURIComponent(code)}` : ""}`);
  }
  if (!row) {
    return (
      <main className="mx-auto flex max-w-2xl flex-1 flex-col items-start justify-center gap-6 px-4 py-16">
        <Elemento tipo="destello" className="size-16 text-oe-orange" />
        <h1 className="text-display-lg">{t("T-558")}</h1>
        <p className="text-lg">{t("T-527")}</p>
        <Link href="/app" className="boton-primario">
          {t("T-004")}
        </Link>
      </main>
    );
  }

  const {
    existing,
    excuseState,
    offerExcuse,
    result,
    view,
    selectable,
    targeted,
    applied,
    boosterName,
    selectorLabels,
  } = await checkInView(
    actor,
    row,
    single(search.r) ?? "",
    single(search.b) ?? "",
    single(search.m) ?? "",
  );
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10">
      <Link href="/app" className="self-start text-titulo" aria-label={inicio}>
        <LogoOE height={72} />
      </Link>
      {/* Una tarjeta de trabajo (ADR-188): el momento de marca es el sello del registro, no el formulario. */}
      <section className="flex flex-col gap-4 rounded-tarjeta border border-superficie-borde bg-superficie p-6 sombra-flota">
        <span className="etiqueta-corta block text-tinta-secundaria">{t("T-534")}</span>
        <h1 className="titulo-pantalla">{t("T-090", { "nombre de la actividad": row.title })}</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-base">
          <div className="flex gap-2">
            <dt className="shrink-0 font-semibold">{cuando}</dt>
            <dd>{formatDateRange(row.startsAt, row.endsAt)}</dd>
          </div>
          {row.location ? (
            <div className="flex gap-2">
              <dt className="shrink-0 font-semibold">{donde}</dt>
              <dd>{row.location}</dd>
            </div>
          ) : null}
          <div className="flex gap-2">
            <dt className="shrink-0 font-semibold">{puntosLabel}</dt>
            <dd>
              {existing?.attendanceExtent === "PARTIAL" || existing?.status === "EXCUSED"
                ? t("T-3598")
                : row.points > 0
                  ? t("T-529", { n: row.points })
                  : t("T-530")}
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-col items-start gap-4" aria-live="polite">
          {actor.membershipStatus === "ON_LEAVE" ? (
            <p className="max-w-prose text-xl font-semibold">{t("T-2041")}</p>
          ) : view.kind === "message" ? (
            <>
              <p className="max-w-prose text-xl font-semibold" data-resultado={result ?? "estado"}>
                {view.text}
              </p>
              {existing?.attendanceExtent === "PARTIAL" ? (
                <>
                  <p className="text-base">
                    {t("T-3581")}: {excuseCell(existing, excuseState?.status)}
                  </p>
                  <Link
                    href={
                      offerExcuse
                        ? `/app/solicitudes?tipo=excusa&ocasion=${encodeURIComponent(row.id)}`
                        : "/app/solicitudes#solicitudes"
                    }
                    className="boton-primario"
                  >
                    {t(offerExcuse ? "T-3584" : "T-3589")}
                  </Link>
                </>
              ) : null}
              {applied ? (
                <p className="text-base font-semibold">
                  {t("T-2462", { booster: boosterName(applied.kind) })}
                </p>
              ) : null}
              {view.success && view.points ? <MomentoExito clave={`asistencia:${row.id}`} /> : null}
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
              <input type="hidden" name="publicId" value={row.publicId} />
              {view.needsCode ? (
                <label className="flex flex-col gap-1 text-base font-semibold">
                  <span>{t("T-098")}</span>
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    defaultValue={code}
                    aria-invalid={view.codeError ? true : undefined}
                    aria-describedby={view.codeError ? "codigo-error" : undefined}
                    className="px-4 py-3 text-2xl tracking-[0.3em]"
                  />
                  {view.codeError ? (
                    <span id="codigo-error" className="text-sm font-normal">
                      {view.codeError}
                    </span>
                  ) : null}
                </label>
              ) : null}
              {selectable.length > 0 ? (
                <label className="flex flex-col gap-1 text-base font-semibold">
                  <span>{t("T-2452")}</span>
                  <select
                    name="boosterId"
                    defaultValue={targeted?.id ?? ""}
                    aria-describedby={view.boosterError ? "booster-error" : undefined}
                    className="px-4 py-3"
                  >
                    <option value="">{selectorLabels[0]}</option>
                    {selectable.map((item) => (
                      <option key={item.id} value={item.id}>
                        {(selectorLabels[1] ?? "")
                          .replace("{booster}", boosterName(item.kind))
                          .replace("{fecha}", formatDate(item.expiresAt))}
                      </option>
                    ))}
                  </select>
                  {targeted ? (
                    <span className="text-sm font-normal">
                      {t("T-2462", { booster: boosterName(targeted.kind) })}
                    </span>
                  ) : null}
                  {view.boosterError ? (
                    <span id="booster-error" role="alert" className="text-sm font-normal">
                      {view.boosterError}
                    </span>
                  ) : null}
                </label>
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
