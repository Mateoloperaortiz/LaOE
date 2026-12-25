import type { Metadata } from "next";
import type { ReactNode } from "react";
import { adminAreaRoles } from "@/app/_authz/admin-area";
import { canAccessBrandCommitments } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { SignOutForm } from "@/modules/identity/components/SignOutForm";
import {
  balanceFor,
  listAchievementsForPerson,
  listApplauseReceived,
} from "@/modules/participation";
import { BadgeArt } from "@/modules/participation/components/BadgeArt";
import { getMyMembership, myEditionOffices } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { AdjustmentsIcon } from "@/shared/ui/icons/AdjustmentsIcon";
import { BriefcaseIcon } from "@/shared/ui/icons/BriefcaseIcon";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { ClipboardCheckIcon } from "@/shared/ui/icons/ClipboardCheckIcon";
import { IdIcon } from "@/shared/ui/icons/IdIcon";
import { StarIcon } from "@/shared/ui/icons/StarIcon";
import { UsersGroupIcon } from "@/shared/ui/icons/UsersGroupIcon";

// «Yo» (ADR-160 regla 1): recoge lo que estaba en «Más», más GH Points con su saldo y el enlace a la
// Operación para quien tiene un rol (ADR-049). Solo enlaces: cada destino conserva su pantalla.

export const metadata: Metadata = { title: tList("T-5052")[4] };

type Row = { href: string; label: string; detail?: string | undefined };

function Group({
  id,
  title,
  icon,
  rows,
  footer,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  rows: Row[];
  footer?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="titulo-seccion">
        {icon}
        {title}
      </h2>
      <ul className="member-row-list flex list-none flex-col rounded-tarjeta bg-superficie p-1 sombra-flota">
        {rows.map((row) => (
          <li key={row.href}>
            <Link
              href={row.href}
              className="flex min-h-12 items-center gap-3 rounded-control px-3 py-2 text-titulo no-underline hover:bg-relleno"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{row.label}</span>
                {row.detail ? (
                  <span className="text-secundario text-tinta-secundaria">{row.detail}</span>
                ) : null}
              </span>
              <ChevronRightIcon size={16} className="shrink-0 text-tinta-secundaria" />
            </Link>
          </li>
        ))}
      </ul>
      {footer}
    </section>
  );
}

export default async function YoPage() {
  const actor = await requireActor("/app/yo");
  const [mine, roles, achievements, applause, canAccessBrands, offices] = await Promise.all([
    getMyMembership(actor.personId),

    adminAreaRoles(actor),
    listAchievementsForPerson(actor.personId),
    listApplauseReceived(actor.personId, 5),
    canAccessBrandCommitments(actor.personId),
    myEditionOffices(actor.personId),
  ]);
  const [aplausosTitulo] = tList("T-4974");
  const recentBadges = achievements.slice(0, 6);
  const [insigniasTitulo, verColeccion] = tList("T-4946");
  const [trayectoria, empalme, semestre] = tList("T-4953");
  const saldo = mine.term ? await balanceFor(actor.personId, mine.term.id) : null;
  const [
    ,
    ,
    comites,
    personas,
    egresados,
    ghPoints,
    permanencia,
    solicitudes,
    convocatorias,
    normativa,
    carnet,
    ajustes,
    ,
    fotos,
  ] = tList("T-061");
  return (
    <div className="flex flex-col gap-6">
      <header className="member-profile-header">
        <div className="flex flex-col gap-1">
          <h1 className="titulo-pantalla">{actor.name}</h1>
          {mine.term ? (
            <p className="text-secundario text-tinta-secundaria">{mine.term.code}</p>
          ) : null}
        </div>
        <Link href="/app/ajustes" className="boton-secundario inline-flex gap-2 items-center">
          <AdjustmentsIcon size={18} />
          {ajustes}
        </Link>
      </header>
      <div className="member-directory">
        <Group
          id="yo-tramites"
          title={t("T-5300")}
          icon={<ClipboardCheckIcon size={22} />}
          rows={[
            { href: "/app/solicitudes", label: solicitudes },
            { href: "/app/convocatorias", label: convocatorias },
            { href: "/app/oportunidades", label: tList("T-5008")[1] ?? "" },
            { href: "/app/normativa", label: normativa },
          ]}
        />
        <Group
          id="yo-participacion"
          icon={<StarIcon size={22} />}
          title={t("T-1665")}
          rows={[
            {
              href: "/app/gh-points",
              label: ghPoints,
              detail: saldo === null ? undefined : t("T-5057", { n: saldo }),
            },
            { href: "/app/permanencia", label: permanencia },
            { href: "/app/yo/trayectoria", label: trayectoria ?? "" },
            { href: "/app/yo/empalme", label: empalme ?? "" },
            { href: "/app/semestre", label: semestre ?? "" },
            { href: "/app/pronosticos", label: tList("T-5150")[0] ?? "" },
          ]}
        />
        <Group
          id="yo-herramientas"
          title={t("T-5301")}
          icon={<BriefcaseIcon size={22} />}
          rows={[
            { href: "/app/disponibilidad", label: t("T-4600") },
            ...(offices.length ||
            roles.isAdmin ||
            roles.boardSeats.some((row) => row.seat === "VP_FINANCE")
              ? [{ href: "/app/macroeventos", label: t("T-6041") }]
              : []),
            ...(canAccessBrands ? [{ href: "/app/marcas", label: t("T-5561") }] : []),
            { href: "/app/mercadeo", label: tList("T-5186")[0] ?? "" },
            { href: "/app/coordinacion", label: tList("T-5195")[0] ?? "" },
            { href: "/app/inventario", label: t("T-4300") },
          ]}
        />
        <Group
          id="yo-comunidad"
          icon={<UsersGroupIcon size={22} />}
          title={t("T-1664")}
          rows={[
            { href: "/app/comites", label: comites },
            { href: "/app/personas", label: personas },
            { href: "/app/egresados", label: egresados },
            { href: "/app/padrinos", label: tList("T-5008")[2] ?? "" },
            ...mine.committees.map((item) => ({
              href: `/app/comites/${item.committeeSlug}/muro`,
              label: t("T-4967", { comité: item.committeeName }),
            })),
            // El directorio institucional (ADR-197 regla 3): lo ve toda la OE.
            { href: "/app/directorio-institucional", label: tList("T-5141")[0] ?? "" },
            { href: "/app/fotos", label: fotos },
          ]}
        />
        <Group
          id="yo-cuenta"
          icon={<IdIcon size={22} />}
          title={t("T-1666")}
          rows={[
            { href: "/app/carnet", label: carnet },
            { href: "/app/avisos", label: tList("T-4889")[0] ?? "" },
            ...(roles.any ? [{ href: "/admin", label: t("T-236") }] : []),
          ]}
          footer={
            <SignOutForm>
              <button type="submit" className="boton-secundario self-start">
                {t("T-231")}
              </button>
            </SignOutForm>
          }
        />
      </div>
      {recentBadges.length > 0 ? (
        <section aria-labelledby="yo-insignias" className="flex flex-col gap-2">
          <h2 id="yo-insignias" className="titulo-seccion">
            {insigniasTitulo}
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
            {recentBadges.map((item) => (
              <li key={item.id} className="flex w-24 flex-col items-center gap-1 text-center">
                <BadgeArt family={item.badge.family} level={item.badge.level} unlocked />
                <span className="text-secundario">{item.badge.name}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/app/gh-points/coleccion"
            className="self-start text-sm font-semibold underline"
          >
            {verColeccion}
          </Link>
        </section>
      ) : null}
      {applause.length > 0 ? (
        <section aria-labelledby="yo-aplausos" className="flex flex-col gap-2">
          <h2 id="yo-aplausos" className="titulo-seccion">
            {aplausosTitulo}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {applause.map((item) => (
              <li key={item.id} className="rounded-tarjeta bg-superficie p-3">
                <span className="font-semibold">{item.fromName}</span>
                <span className="block">{item.message}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
