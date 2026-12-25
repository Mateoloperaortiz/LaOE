import type { Screen } from "../api";
import { isTabletDevice } from "../tabletDevice";
import { tabletPageWidth } from "../tabletLayout";
import { isTabletReadingPage, tabletPageMetrics, tabletTools } from "../tabletPageLayout";

type Viewport = {
  sidePane: boolean;
  viewportWidth: number;
  width: number;
  height: number;
  fontScale: number;
};

/** Lo que se sabe de la pantalla por su ruta y su espacio, antes de pedirla. */
export function screenFrame(
  path: string,
  { sidePane, viewportWidth, width, height, fontScale }: Viewport,
) {
  const page = path.split("?")[0];
  const tabletMain = !sidePane && isTabletDevice;
  const metrics = tabletPageMetrics(Math.min(viewportWidth, tabletPageWidth), fontScale);
  const roomForSidebar = metrics.columns && height >= 500;
  const reading = isTabletReadingPage(path);
  const agendaPage = tabletMain && page === "/app/agenda";
  const articleSidebar =
    tabletMain && roomForSidebar && reading && page.startsWith("/app/normativa/");
  return {
    page,
    tabletMain,
    metrics,
    roomForSidebar,
    reading,
    agendaPage,
    fontScale,
    viewportWidth,
    pad: tabletMain ? metrics.inset : width >= 900 && !sidePane ? 28 : 18,
    gallery: tabletMain && page === "/app/fotos",
    album: tabletMain && page.startsWith("/app/fotos/"),
    memberCards: tabletMain || (sidePane && page === "/app/asistencia"),
    requestPath: agendaPage ? page : articleSidebar ? `${path}&indice=lateral` : path,
  };
}
type Frame = ReturnType<typeof screenFrame>;

/** Destinos que ya traen su propia composición y navegación de tableta. */
const dedicatedPages = [
  "/app/juegos",
  "/app/asistencia",
  "/app/egresados",
  "/app/personas",
  "/app/directorio-institucional",
];

/** Cómo se reparte la pantalla recibida entre la barra lateral, la cabecera y la lista. */
export function screenLayout(frame: Frame, screen: Screen | null) {
  const { page, tabletMain, metrics, pad } = frame;
  const sections = screen?.sections ?? [];
  const home = isTabletDevice && page === "/app" && !!screen?.home;
  const agenda = frame.agendaPage && sections.some((section) => section.id === "agenda");
  const photos = frame.gallery || frame.album;
  const games = page === "/app/juegos";
  const workspace =
    tabletMain &&
    !home &&
    !agenda &&
    !photos &&
    !dedicatedPages.includes(page) &&
    !screen?.delivery &&
    !screen?.logistics;
  const tools = workspace && screen ? tabletTools(screen, page) : [];
  const body = sections.filter((section) => !tools.includes(section));
  const sidebar =
    workspace &&
    frame.roomForSidebar &&
    body.some((section) => section.rows.length || section.title || section.id === "native-push");
  const maxWidth = tabletMain ? tabletPageWidth : 880;
  return {
    ...frame,
    home,
    agenda,
    games,
    workspace,
    tools,
    sidebar,
    maxWidth,
    reader: workspace && frame.reading,
    innerWidth: sidebar
      ? metrics.body
      : Math.max(0, Math.min(maxWidth, frame.viewportWidth) - 2 * pad),
    anchors: workspace ? body.filter((section) => section.title) : [],
    polls:
      tabletMain && screen?.logistics?.kind === "availability"
        ? sections.find((section) => section.id === "polls")
        : undefined,
    reservation:
      tabletMain && screen?.delivery
        ? sections.find((section) => section.id === "reservation" && section.rows.length === 1)
        : undefined,
  };
}
export type Layout = ReturnType<typeof screenLayout>;

export function listStyle({ tabletMain, sidebar, reader, pad, maxWidth, viewportWidth }: Layout) {
  const centeredReader = reader && !sidebar;
  return {
    paddingLeft: sidebar ? 16 : pad,
    paddingRight: pad,
    paddingTop: tabletMain ? (viewportWidth >= 720 ? 32 : 20) : 16,
    paddingBottom: 40,
    width: "100%",
    maxWidth: centeredReader ? 760 : maxWidth,
    alignSelf: tabletMain && !centeredReader ? "flex-start" : "center",
  } as const;
}
