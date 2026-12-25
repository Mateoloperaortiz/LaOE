/** Si Mi OE corre instalada, sin la barra del navegador. Safari de iPhone lo dice en `navigator`. */
export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}
