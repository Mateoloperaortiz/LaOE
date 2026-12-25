import { loadMemberHome } from "@/app/_reads/member-home";
import { InstallBanner } from "@/modules/comms/components/InstallBanner";
import { requireActor } from "@/modules/identity";
import { t, tList } from "@/shared/copy";
import { AnnouncementList } from "./_ui/AnnouncementList";
import { GoalProgress } from "./_ui/GoalProgress";
import { Block, SURFACE } from "./_ui/home/Block";
import { Committees } from "./_ui/home/Committees";
import { Header } from "./_ui/home/Header";
import { Permanence } from "./_ui/home/Permanence";
import { Play } from "./_ui/home/Play";
import { Todo } from "./_ui/home/Todo";
import { MemberAgenda } from "./_ui/MemberAgenda";

// «Hoy», el inicio de Mi OE (ADR-160): los bloques van por urgencia y uno sin contenido no aparece.

export default async function AppHome() {
  const actor = await requireActor("/app");
  const home = await loadMemberHome(actor);
  const { mine, announcements, participationAllowed, goal, nextItem } = home;
  const [installTitle, installText, installButton] = tList("T-1092");
  return (
    <div className="member-home">
      <Header name={actor.name} term={mine.term} unread={home.unread} balance={home.balance} />

      <div className="member-home-columns">
        <div className="member-home-column">
          <Todo home={home} />
          {home.allDone ? (
            <p className="text-secundario text-tinta-secundaria">{t("T-1682")}</p>
          ) : null}

          {nextItem ? (
            <Block
              id="lo-que-sigue"
              title={tList("T-4890")[0]}
              link={{ href: "/app/agenda", label: t("T-1667") }}
            >
              <MemberAgenda
                items={[nextItem]}
                personId={actor.personId}
                participationAllowed={participationAllowed}
                preview
              />
            </Block>
          ) : null}

          <Permanence home={home} personId={actor.personId} />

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
            <Block id="meta-del-parche" title={tList("T-4975")[0]}>
              <div className={`flex flex-col gap-2 p-4 ${SURFACE}`}>
                <GoalProgress goal={goal} />
              </div>
            </Block>
          ) : null}

          {participationAllowed ? (
            <Play challenge={home.nextChallenge} waiting={home.nextChallengeTerm !== null} />
          ) : null}

          <Committees committees={mine.committees} />

          {home.devices === 0 ? (
            <InstallBanner
              title={installTitle}
              text={installText}
              button={installButton}
              dismiss={t("T-1093")}
              href="/app/ajustes#notificaciones"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
