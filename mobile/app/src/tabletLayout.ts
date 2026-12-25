export const desktopPageWidth = 1152;

export function isTabletWindow(width: number, height: number, tabletDevice: boolean) {
  return tabletDevice && width >= 720 && height >= 500;
}

export function showsContextPane(root: string, path: string, width: number, fontScale: number) {
  if (width < 1080 || fontScale > 1.35) return false;
  const page = path.split("?")[0];
  return (
    (root === "/app/asistencia" && page === "/app/carnet") ||
    (root === "/app" && (page === "/app/pronosticos" || page.startsWith("/a/")))
  );
}
