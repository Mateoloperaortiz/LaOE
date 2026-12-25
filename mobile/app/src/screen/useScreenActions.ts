import { useRef, useState } from "react";
import { Linking } from "react-native";
import { type Command, errorMessage, origin, type Row, runCommand } from "../api";
import { t } from "../copy";
import { openFile } from "../files";
import { isLocalRoute } from "../routes";
import type { LineScroll } from "./useLineScroll";

/** Convierte un enlace de la casa en su ruta; los anclajes de Ajustes tienen pantalla propia. */
function localTarget(href: string) {
  let target = href;
  if (href.startsWith(`${origin}/`)) {
    const { pathname, search, hash } = new URL(href);
    target = pathname + search + hash;
  }
  const settings =
    /^\/app\/ajustes#(mis-datos|notificaciones|calendario|sesiones|consentimientos|privacidad)$/.exec(
      target,
    );
  if (settings) return `/app/ajustes/${settings[1]}`;
  const [route] = target.split("#");
  return isLocalRoute(route) ? route : target;
}

async function follow(href: string, open: (path: string) => void) {
  const target = localTarget(href);
  if (!isLocalRoute(target)) {
    if (!/^(?:https:\/\/|mailto:|tel:)/i.test(target)) throw new Error(t("T-032"));
    await Linking.openURL(target);
  } else if (target.startsWith("/api/")) await openFile(target);
  else if (/^\/(?:app|admin|a\/|f\/)/.test(target) || target === "/autorizacion") open(target);
  else await Linking.openURL(origin + target);
}

type Options = {
  path: string;
  open: (path: string) => void;
  afterConsent: () => Promise<void>;
  signOut: () => Promise<void>;
  onActionCommitted?: () => void;
  refresh: () => void;
  scroll: LineScroll;
};

/** Lo que hace cada toque de la pantalla. Un solo trabajo a la vez: `busy` es el que corre. */
export function useScreenActions(options: Options) {
  const { path, open: navigate, refresh, scroll } = options;
  const [form, setForm] = useState<Command | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);

  async function runLocked(id: string, work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(id);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  async function open(href: string) {
    setError(null);
    scroll.reset();
    if (/^\/api\/fotos\/[a-z0-9]{10,40}$/.test(href)) return setPhoto(href);
    if (href.startsWith("#")) return scroll.toSection(href.slice(1));
    try {
      await follow(href, navigate);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function execute(action: Command, fields: Record<string, string>) {
    return runLocked(action.id, async () => {
      setError(null);
      const { href } = await runCommand(action.id, { ...action.values, ...fields });
      if (action.id === "consent") {
        await options.afterConsent();
        setForm(null);
        return;
      }
      options.onActionCommitted?.();
      setForm(null);
      if (href === path) refresh();
      else await open(href);
    });
  }
  function pressRow({ action, browser, href }: Row) {
    if (browser && href && isLocalRoute(href))
      void Linking.openURL(origin + href).catch((e) => setError(errorMessage(e)));
    else if (action?.fields?.length) {
      setError(null);
      setForm(action);
    } else if (action) void execute(action, {});
    else if (href) void open(href);
  }
  return {
    form,
    photo,
    busy,
    error,
    open,
    execute,
    pressRow,
    setPhoto,
    closeForm() {
      setForm(null);
      setError(null);
    },
    logout: () => runLocked("logout", options.signOut),
  };
}
export type ScreenActions = ReturnType<typeof useScreenActions>;
