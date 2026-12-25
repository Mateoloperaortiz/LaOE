import { type Actor, ForbiddenError } from "@/modules/identity";
import { t } from "@/shared/copy";
import { mobileActor, mobileJson } from "../_lib/access";
import { handoverScreen, trajectoryScreen } from "../_lib/account-history";
import { adminRequestsScreen } from "../_lib/admin-requests";
import { assemblyScreen } from "../_lib/assembly";
import { attendanceScreen, cardScreen, checkInScreen } from "../_lib/attendance";
import { meetingScreen, weekScreen } from "../_lib/availability";
import { callScreen, callsScreen } from "../_lib/calls";
import {
  alumniScreen,
  announcementScreen,
  consentScreen,
  mentorshipScreen,
  opportunitiesScreen,
} from "../_lib/community";
import { coordinationScreen } from "../_lib/coordination";
import { deliveriesScreen } from "../_lib/deliveries";
import {
  committeeScreen,
  committeesScreen,
  institutionScreen,
  peopleScreen,
} from "../_lib/directory";
import { fieldScreen, hostScreen } from "../_lib/field";
import { judgeScreen } from "../_lib/field-judge";
import { publicFormScreen, surveyScreen } from "../_lib/forms";
import { gamesScreen, leagueScreen } from "../_lib/games";
import { inventoryScreen } from "../_lib/inventory";
import { albumScreen, documentScreen, galleryScreen, libraryScreen } from "../_lib/library";
import { marketingScreen } from "../_lib/marketing";
import { agendaScreen, homeScreen, inboxScreen, profileScreen } from "../_lib/member";
import type { MobileScreen } from "../_lib/model";
import { occasionConsoleScreen } from "../_lib/occasion-console";
import { operationScreen } from "../_lib/operation";
import { predictionsScreen } from "../_lib/predictions";
import { requestsScreen } from "../_lib/requests";
import { badgesScreen, pointsScreen, withPointTabs } from "../_lib/rewards";
import { boosterScreen, challengeScreen, challengesScreen } from "../_lib/rewards-challenges";
import { permanenceScreen, semesterScreen } from "../_lib/semester";
import {
  calendarScreen,
  consentSettingsScreen,
  notificationScreen,
  ownDataScreen,
  privacyScreen,
  sessionsScreen,
  settingsScreen,
  stepScreen,
} from "../_lib/settings";
import { wallScreen } from "../_lib/wall";

type Resolved = MobileScreen | null | Promise<MobileScreen | null>;

const screens = new Map<string, (actor: Actor, url: URL) => Resolved>([
  ["/app", homeScreen],
  ["/app/normativa", (_, url) => libraryScreen(url)],
  ["/app/fotos", galleryScreen],
  ["/app/personas", (_, url) => peopleScreen(url)],
  ["/app/directorio-institucional", (_, url) => institutionScreen(url)],
  ["/app/comites", committeesScreen],
  ["/app/coordinacion", coordinationScreen],
  ["/app/mercadeo", marketingScreen],
  ["/app/pronosticos", predictionsScreen],
  ["/app/solicitudes", requestsScreen],
  ["/app/convocatorias", callsScreen],
  ["/app/agenda", agendaScreen],
  ["/app/asistencia", attendanceScreen],
  ["/app/carnet", cardScreen],
  ["/app/juegos", gamesScreen],
  ["/app/juegos/liga", leagueScreen],
  ["/app/yo", profileScreen],
  ["/app/avisos", inboxScreen],
  ["/app/egresados", alumniScreen],
  ["/app/padrinos", mentorshipScreen],
  ["/app/oportunidades", opportunitiesScreen],
  ["/autorizacion", consentScreen],
  ["/app/inventario", inventoryScreen],
  ["/app/disponibilidad", weekScreen],
  ["/app/permanencia", permanenceScreen],
  ["/app/semestre", semesterScreen],
  ["/app/gh-points", withPointTabs(pointsScreen)],
  ["/app/gh-points/retos", withPointTabs(challengesScreen)],
  ["/app/gh-points/boosters", withPointTabs(boosterScreen)],
  ["/app/gh-points/coleccion", withPointTabs(badgesScreen)],
  ["/app/ajustes", settingsScreen],
  ["/app/ajustes/mis-datos", ownDataScreen],
  ["/app/ajustes/notificaciones", notificationScreen],
  ["/app/ajustes/calendario", calendarScreen],
  ["/app/ajustes/sesiones", sessionsScreen],
  ["/app/ajustes/consentimientos", consentSettingsScreen],
  ["/app/ajustes/privacidad", privacyScreen],
  ["/app/ajustes/verificar", (_, url) => stepScreen(url)],
  ["/app/yo/trayectoria", trajectoryScreen],
  ["/app/yo/empalme", handoverScreen],
  ["/admin/campo", fieldScreen],
  ["/admin/solicitudes", adminRequestsScreen],
  ["/admin/inventario/entregas", deliveriesScreen],
]);

/**
 * Las rutas con parámetros: la pantalla recibe lo que captura el patrón. Los de `/admin` son más
 * anchos que un id: uno mal formado es un 404 de su pantalla, no un enlace al navegador.
 */
const patterns: [RegExp, (actor: Actor, url: URL, ...params: string[]) => Resolved][] = [
  [/^\/app\/comites\/([a-z0-9-]{1,80})\/muro$/, (actor, _, slug) => wallScreen(actor, slug)],
  [/^\/app\/asamblea\/([a-z0-9-]{1,64})$/, (actor, _, id) => assemblyScreen(actor, id)],
  [/^\/f\/([a-z0-9-]{2,60})$/, (actor, url, slug) => publicFormScreen(actor, slug, url)],
  [
    /^\/app\/encuestas\/([a-z0-9]{8,64})$/,
    (actor, _, inviteId) => surveyScreen(actor, { inviteId }),
  ],
  [/^\/app\/encuesta\/([A-Za-z0-9_-]{24,64})$/, (actor, _, token) => surveyScreen(actor, token)],
  [/^\/app\/normativa\/([a-z0-9]{10,40})$/, (actor, url, id) => documentScreen(actor, id, url)],
  [
    /^\/app\/fotos\/([a-z0-9-]+)\/([a-z0-9-]+)$/,
    (_, url, collection, album) => albumScreen(collection, album, url),
  ],
  [/^\/app\/comites\/([a-z0-9-]+)$/, (actor, _, slug) => committeeScreen(actor, slug)],
  [/^\/app\/convocatorias\/([a-z0-9-]{10,40})$/, (actor, _, id) => callScreen(actor, id)],
  [/^\/a\/([a-z0-9]{10})$/, (actor, url, id) => checkInScreen(actor, id, url)],
  [/^\/app\/cartelera\/([a-z0-9]{10,40})$/, (actor, _, id) => announcementScreen(actor, id)],
  [/^\/app\/disponibilidad\/reuniones\/([^/]{1,100})$/, (actor, _, id) => meetingScreen(actor, id)],
  [
    /^\/app\/gh-points\/retos\/([a-z0-9]{10,40})$/,
    (actor, url, id) => withPointTabs(() => challengeScreen(actor, id))(actor, url),
  ],
  [/^\/admin\/ocasiones\/([a-z0-9-]+)$/, (actor, url, id) => occasionConsoleScreen(actor, id, url)],
  [/^\/admin\/ocasiones\/([a-z0-9-]+)\/anfitrion$/, (actor, url, id) => hostScreen(actor, id, url)],
  [/^\/admin\/the-games\/([^/]+)\/juez$/, (actor, _, id) => judgeScreen(actor, id)],
];

/** Null es un 404. Lo que no está en las tablas puede ser una herramienta de escritorio. */
async function resolveScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  const screen = screens.get(url.pathname);
  if (screen) return screen(actor, url);
  for (const [pattern, resolve] of patterns) {
    const match = pattern.exec(url.pathname);
    if (match) return resolve(actor, url, ...match.slice(1));
  }
  return operationScreen(actor, url);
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
