import { type Actor, ForbiddenError } from "@/modules/identity";
import { t } from "@/shared/copy";
import { mobileActor, mobileJson } from "../_lib/access";
import { assemblyScreen } from "../_lib/assembly";
import { attendanceScreen, cardScreen, checkInScreen } from "../_lib/attendance";
import { callScreen, callsScreen } from "../_lib/calls";
import {
  alumniScreen,
  announcementScreen,
  consentScreen,
  mentorshipScreen,
  opportunitiesScreen,
} from "../_lib/community";
import { coordinationScreen, marketingScreen } from "../_lib/coordination";
import {
  committeeScreen,
  committeesScreen,
  institutionScreen,
  peopleScreen,
} from "../_lib/directory";
import { resolveFieldOperationScreen } from "../_lib/field-operations";
import { publicFormScreen, surveyScreen } from "../_lib/forms";
import { gamesScreen, leagueScreen } from "../_lib/games";
import { albumScreen, documentScreen, galleryScreen, libraryScreen } from "../_lib/library";
import { resolveLogisticsScreen } from "../_lib/logistics";
import { agendaScreen, homeScreen, inboxScreen, profileScreen } from "../_lib/member";
import type { MobileScreen } from "../_lib/model";
import { operationScreen } from "../_lib/operation";
import { predictionsScreen } from "../_lib/predictions";
import { requestsScreen } from "../_lib/requests";
import { resolveRewardsScreen } from "../_lib/rewards";
import { resolveAccountScreen } from "../_lib/settings";
import { wallScreen } from "../_lib/wall";

async function resolveScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  switch (url.pathname) {
    case "/app":
      return homeScreen(actor);
    case "/app/normativa":
      return libraryScreen(url);
    case "/app/fotos":
      return galleryScreen();
    case "/app/personas":
      return peopleScreen(url);
    case "/app/directorio-institucional":
      return institutionScreen(url);
    case "/app/comites":
      return committeesScreen(actor, url);
    case "/app/coordinacion":
      return coordinationScreen(actor, url);
    case "/app/mercadeo":
      return marketingScreen(actor);
    case "/app/pronosticos":
      return predictionsScreen(actor, url);
    case "/app/solicitudes":
      return requestsScreen(actor, url);
    case "/app/convocatorias":
      return callsScreen(actor, url);
    case "/app/agenda":
      return agendaScreen(actor, url);
    case "/app/asistencia":
      return attendanceScreen();
    case "/app/carnet":
      return cardScreen(actor, url);
    case "/app/juegos":
      return gamesScreen(actor, url);
    case "/app/juegos/liga":
      return leagueScreen(actor);
    case "/app/yo":
      return profileScreen(actor);
    case "/app/avisos":
      return inboxScreen(actor, url);
    case "/app/egresados":
      return alumniScreen(actor);
    case "/app/padrinos":
      return mentorshipScreen(actor);
    case "/app/oportunidades":
      return opportunitiesScreen(actor);

    case "/autorizacion":
      return consentScreen();
  }
  const wall = /^\/app\/comites\/([a-z0-9-]{1,80})\/muro$/.exec(url.pathname)?.[1];
  if (wall) return wallScreen(actor, wall);
  const assembly = /^\/app\/asamblea\/([a-z0-9-]{1,64})$/.exec(url.pathname)?.[1];
  if (assembly) return assemblyScreen(actor, assembly);
  const form = /^\/f\/([a-z0-9-]{2,60})$/.exec(url.pathname)?.[1];
  if (form) return publicFormScreen(actor, form, url);
  const invite = /^\/app\/encuestas\/([a-z0-9]{8,64})$/.exec(url.pathname)?.[1];
  if (invite) return surveyScreen(actor, { inviteId: invite });
  const token = /^\/app\/encuesta\/([A-Za-z0-9_-]{24,64})$/.exec(url.pathname)?.[1];
  if (token) return surveyScreen(actor, token);
  const doc = /^\/app\/normativa\/([a-z0-9]{10,40})$/.exec(url.pathname)?.[1];
  if (doc) return documentScreen(actor, doc, url);
  const album = /^\/app\/fotos\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(url.pathname);
  if (album?.[1] && album[2]) return albumScreen(album[1], album[2], url);
  const committee = /^\/app\/comites\/([a-z0-9-]+)$/.exec(url.pathname)?.[1];
  if (committee) return committeeScreen(actor, committee);
  const call = /^\/app\/convocatorias\/([a-z0-9-]{10,40})$/.exec(url.pathname)?.[1];
  if (call) return callScreen(actor, call);
  const attendance = /^\/a\/([a-z0-9]{10})$/.exec(url.pathname)?.[1];
  if (attendance) return checkInScreen(actor, attendance, url);
  const board = /^\/app\/cartelera\/([a-z0-9]{10,40})$/.exec(url.pathname)?.[1];
  if (board) return announcementScreen(actor, board);
  return (
    (await resolveFieldOperationScreen(actor, url)) ??
    (await resolveLogisticsScreen(actor, url)) ??
    (await resolveRewardsScreen(actor, url)) ??
    (await resolveAccountScreen(actor, url)) ??
    operationScreen(actor, url)
  );
}

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "/app";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.length > 4096)
    return mobileJson({ error: t("T-2721") }, 400);
  const url = new URL(path, "https://casa.invalid");
  const actor = await mobileActor(url.pathname);
  if (actor instanceof Response) return actor;
  try {
    const screen = await resolveScreen(actor, url);
    return screen ? mobileJson(screen) : mobileJson({ error: t("T-2721") }, 404);
  } catch (error) {
    if (error instanceof ForbiddenError) return mobileJson({ error: t("T-412") }, 403);
    throw error;
  }
}
