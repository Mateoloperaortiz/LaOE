import type { ReactNode } from "react";
import { InstallBanner } from "@/modules/comms/components/InstallBanner";
import { requireActor } from "@/modules/identity";
import { COLLECTIVE_GOAL_METRICS, dayKeyFor, gameEditionFor } from "@/modules/participation";
import { ChallengeCard } from "@/modules/participation/components/ChallengeCard";
import { committeeRolesLabel } from "@/modules/people";
import { ProjectionPending } from "@/modules/permanence/components/Desglose";
import { hasProjection, visibleNotices } from "@/modules/permanence/components/projection";
import { TeamParticipations } from "@/modules/permanence/components/TeamParticipations";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Elemento, LogoComite, Progreso } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Banner } from "@/shared/ui/Banner";
import { buttonClass } from "@/shared/ui/Button";
import { BellIcon } from "@/shared/ui/icons/BellIcon";
import { CalendarEventIcon } from "@/shared/ui/icons/CalendarEventIcon";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { ClipboardCheckIcon } from "@/shared/ui/icons/ClipboardCheckIcon";
import { DeviceGamepad2Icon } from "@/shared/ui/icons/DeviceGamepad2Icon";
import { IdIcon } from "@/shared/ui/icons/IdIcon";
import { UsersGroupIcon } from "@/shared/ui/icons/UsersGroupIcon";
import { formatCount } from "@/shared/ui/list-navigation";
import { noticeText } from "./_ui/avisos";
import { loadMemberHome } from "./_ui/home-data";
import { MemberAgenda } from "./_ui/MemberAgenda";
import { TODO_KINDS } from "./_ui/today-items";
import { markStepAction } from "./actions";
import { AnnouncementList } from "./cartelera/AnnouncementList";

// «Hoy», el inicio de Mi OE (ADR-160 regla 2, tramo M2): los bloques van por urgencia y uno sin
// contenido no aparece. Te toca, Lo que sigue, Tu permanencia, Cartelera, Juegos y retos, Tus comités.
// El carnet ya no tiene atajo aquí: vive en «Asistencia», el botón central de la barra.

const SURFACE = "rounded-tarjeta border border-superficie-borde bg-superficie sombra-flota";

function Block({
  id,
  title,
  link,
  children,
}: {
  id: string;
  title: string;
  link?: { href: string; label: string } | undefined;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={id} className="titulo-seccion">
          {title}
        </h2>
        {link ? (
          <Link
            href={link.href}
            className="text-secundario text-enlace underline underline-offset-4"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export default async function AppHome() {
  const actor = await requireActor("/app");
  const {
    mine,
    announcements,
    devices,
    unread,
    participationAllowed,
    onboardingTermId,
    saldo,
    permanence,
    todo,
    goal,
    committeeNames,
    teams,
    pendingSteps,
    doneSteps,
    allDone,
    siguiente,
    nextChallengeTerm,
    nextChallenge,
    showPermanence,
  } = await loadMemberHome(actor);
  const [avisoTitulo, avisoTexto, avisoBoton] = tList("T-1092");
  const bellLabels = tList("T-4889");
  const [loQueSigue, teToca, juegosYRetos] = tList("T-4890");
  const todoLabels = tLabels("T-4891", TODO_KINDS);
  const now = new Date();
  const date = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Bogota",
  }).format(now);
  return (
    <div className="member-home">
      <header className="member-home-header">
        <div>
          <h1>{t("T-060", { "nombre preferido": actor.name })}</h1>
          <p>
            <time dateTime={dayKeyFor(now)}>{date}</time>
            {mine.term ? ` · ${mine.term.code}` : null}
          </p>
        </div>
        <Elemento tipo="bucle" className="member-home-art" />
        <div className="member-home-utilities">
          <Link
            href="/app/avisos"
            className="member-bell"
            aria-label={
              unread === 0
                ? bellLabels[0]
                : formatCount(unread, { one: bellLabels[1] ?? "", other: bellLabels[2] ?? "" })
            }
          >
            <BellIcon size={20} />
            {unread > 0 ? (
              <span className="member-bell-count" aria-hidden="true">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </Link>
          {mine.term ? (
            <Link href="/app/gh-points" className="member-home-saldo">
              <strong>{t("T-065", { n: saldo })}</strong>
              <span>{t("T-555")}</span>
            </Link>
          ) : null}
        </div>
      </header>

      <div className="member-home-columns">
        <div className="member-home-column">
          {pendingSteps.length > 0 || todo.length > 0 ? (
            <Block id="te-toca" title={teToca}>
              {pendingSteps.length > 0 && onboardingTermId ? (
                <div className="flex flex-col gap-2">
                  <p className="etiqueta-corta text-tinta-secundaria">{t("T-066")}</p>
                  <ol className={`flex list-none flex-col p-1 ${SURFACE}`}>
                    {pendingSteps.map((step) => (
                      <li
                        key={step.key}
                        className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                      >
                        <span className="font-semibold text-titulo">{step.label}</span>
                        <ActionForm action={markStepAction}>
                          <input type="hidden" name="termId" value={onboardingTermId} />
                          <input type="hidden" name="stepKey" value={step.key} />
                          <AdminSubmitButton
                            type="submit"
                            className={buttonClass({ variant: "secundaria", size: "compacto" })}
                          >
                            {t("T-377")}
                          </AdminSubmitButton>
                        </ActionForm>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {todo.length > 0 ? (
                <ul className={`member-row-list flex list-none flex-col p-1 ${SURFACE}`}>
                  {todo.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="flex min-h-12 items-center gap-3 rounded-control px-3 py-2 text-titulo no-underline hover:bg-relleno"
                      >
                        <span className="member-todo-icon">
                          {item.kind === "card" ? (
                            <IdIcon size={21} />
                          ) : item.kind === "availability" ? (
                            <CalendarEventIcon size={21} />
                          ) : (
                            <ClipboardCheckIcon size={21} />
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-semibold">
                            {todoLabels[item.kind].replace("{asunto}", item.subject)}
                          </span>
                          {item.due ? (
                            <span className="text-secundario text-tinta-secundaria">
                              {t("T-4892", { fecha: formatDate(item.due) })}
                            </span>
                          ) : null}
                        </span>
                        <ChevronRightIcon size={16} className="shrink-0 text-tinta-secundaria" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {doneSteps.length > 0 ? (
                <details className="text-secundario text-tinta-secundaria">
                  <summary>{t("T-1677", { n: doneSteps.length })}</summary>
                  <ul className="mt-2 flex list-none flex-col gap-1 p-0">
                    {doneSteps.map((step) => (
                      <li key={step.key}>{step.label}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </Block>
          ) : null}
          {allDone ? <p className="text-secundario text-tinta-secundaria">{t("T-1682")}</p> : null}

          {siguiente ? (
            <Block
              id="lo-que-sigue"
              title={loQueSigue}
              link={{ href: "/app/agenda", label: t("T-1667") }}
            >
              <MemberAgenda
                items={[siguiente]}
                personId={actor.personId}
                participationAllowed={participationAllowed}
                preview
              />
            </Block>
          ) : null}

          {showPermanence && permanence ? (
            <Block
              id="permanencia"
              title={t("T-110")}
              link={{ href: "/app/permanencia", label: t("T-699") }}
            >
              {mine.term && teams?.size ? (
                <TeamParticipations items={teams.get(actor.personId) ?? []} term={mine.term.code} />
              ) : null}
              {visibleNotices(permanence).map((notice) => (
                <Banner
                  key={`${notice.kind}-${notice.committeeId ?? notice.occasionId ?? ""}`}
                  tone={
                    notice.kind === "NO_ALCANZA" || notice.kind === "MANDATORY_ASSEMBLY"
                      ? "aviso"
                      : "info"
                  }
                >
                  {noticeText(notice, committeeNames)}{" "}
                  {notice.kind === "EVALUATIONS_PENDING" ||
                  notice.kind === "EVALUATION_WINDOW_OPENED" ? (
                    <Link href="/admin/permanencia/evaluaciones" className="underline">
                      {t("T-700")}
                    </Link>
                  ) : null}
                </Banner>
              ))}
              <ul className={`flex list-none flex-col gap-4 p-4 ${SURFACE}`}>
                {permanence.result.results.map((item) => {
                  const comité = committeeNames.get(item.committeeId) ?? "";
                  if (!hasProjection(permanence.result, item, !permanence.live))
                    return (
                      <li key={item.committeeId} className="flex flex-col gap-1">
                        <span className="text-sm text-tinta-secundaria">{comité}</span>
                        <ProjectionPending
                          generalMissing={!permanence.result.general.length}
                          committeeMissing={!item.criteria.length}
                          committee={comité}
                        />
                      </li>
                    );
                  return (
                    <li key={item.committeeId} className="flex flex-col gap-2">
                      <span className="font-semibold text-titulo">
                        {t("T-064", { comité, n: Math.round(item.total), umbral: item.threshold })}
                      </span>
                      <Progreso
                        valor={item.total}
                        maximo={Math.max(
                          item.threshold,
                          permanence.result.generalMax + item.committeeMax,
                          1,
                        )}
                        umbral={item.threshold}
                        nombre={comité}
                        etiqueta={t("T-706", { n: Math.round(item.total), umbral: item.threshold })}
                      />
                    </li>
                  );
                })}
              </ul>
            </Block>
          ) : null}

          {announcements.length > 0 ? (
            <Block
              id="cartelera"
              title={t("T-301")}
              link={{ href: "/app/cartelera", label: t("T-1041") }}
            >
              <AnnouncementList announcements={announcements} />
            </Block>
          ) : null}
        </div>
        <div className="member-home-column">
          {goal ? (
            <Block id="meta-del-parche" title={tList("T-4975")[0] ?? ""}>
              <div className={`flex flex-col gap-2 p-4 ${SURFACE}`}>
                <span className="font-semibold">{goal.title}</span>
                <progress
                  max={goal.target}
                  value={Math.min(goal.progress, goal.target)}
                  aria-label={goal.title}
                />
                <span className="text-secundario text-tinta-secundaria">
                  {t("T-4976", { n: goal.progress, meta: goal.target })} ·{" "}
                  {tLabels("T-4977", COLLECTIVE_GOAL_METRICS)[goal.metric]}
                </span>
                {goal.done ? <span className="font-semibold">{tList("T-4975")[1]}</span> : null}
              </div>
            </Block>
          ) : null}

          {participationAllowed ? (
            <Block
              id="juegos-y-retos"
              title={juegosYRetos}
              link={nextChallenge ? { href: "/app/juegos", label: t("T-4893") } : undefined}
            >
              {nextChallenge ? (
                <div className="flex flex-col items-start gap-3">
                  <p className="etiqueta-corta text-tinta-secundaria">{t("T-2445")}</p>
                  <ChallengeCard card={nextChallenge} />
                  <Link
                    href={`/app/gh-points/retos/${nextChallenge.id}`}
                    className={buttonClass({ variant: "secundaria" })}
                  >
                    {t("T-2446")}
                  </Link>
                </div>
              ) : (
                // Sin reto que mostrar, el bloque no queda vacío: lleva a los juegos del día.
                <Link href="/app/juegos" className="member-play-link">
                  <DeviceGamepad2Icon size={36} className="shrink-0" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{t("T-4893")}</span>
                    <span className="text-secundario text-tinta-secundaria">
                      {t("T-4894", { n: gameEditionFor(dayKeyFor(now)) })}
                    </span>
                    {nextChallengeTerm ? (
                      <span className="text-secundario text-tinta-secundaria">{t("T-2447")}</span>
                    ) : null}
                  </span>
                  <ChevronRightIcon size={16} className="shrink-0 text-tinta-secundaria" />
                </Link>
              )}
            </Block>
          ) : null}

          {mine.committees.length > 0 ? (
            <Block id="tus-comites" title={t("T-375")}>
              <ul className="grid list-none gap-3 p-0 sm:grid-cols-2 min-[960px]:grid-cols-1">
                {mine.committees.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/app/comites/${item.committeeSlug}`}
                      className={`flex items-center gap-4 p-4 no-underline ${SURFACE}`}
                    >
                      {item.logoKey ? (
                        <span aria-hidden="true">
                          <LogoComite
                            slug={item.logoKey}
                            name={item.committeeName}
                            size={32}
                            className="shrink-0"
                          />
                        </span>
                      ) : (
                        <UsersGroupIcon size={28} className="shrink-0" />
                      )}
                      <span className="flex flex-col">
                        <span className="titulo-tarjeta">{item.committeeName}</span>
                        <span className="text-secundario text-tinta-secundaria">
                          {committeeRolesLabel(item.roles, item.roleLabel)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}

          {devices === 0 ? (
            <InstallBanner
              title={avisoTitulo}
              text={avisoTexto}
              button={avisoBoton}
              dismiss={t("T-1093")}
              href="/app/ajustes#notificaciones"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
