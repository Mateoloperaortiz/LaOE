"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AdminFormDrafts } from "@/shared/admin-kit/AdminFormDrafts";
import type { AdminNavGroup } from "@/shared/admin-kit/navigation";
import { SPACE_KEYS } from "@/shared/admin-kit/operation-keys";
import { t, tList } from "@/shared/copy/client";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { AreaSwitch } from "@/shared/ui/AreaSwitch";
import { ChevronDownIcon } from "@/shared/ui/icons/ChevronDownIcon";
import { LayoutSidebarLeftCollapseIcon } from "@/shared/ui/icons/LayoutSidebarLeftCollapseIcon";
import { LayoutSidebarLeftExpandIcon } from "@/shared/ui/icons/LayoutSidebarLeftExpandIcon";
import { Menu2Icon } from "@/shared/ui/icons/Menu2Icon";
import { UserCircleIcon } from "@/shared/ui/icons/UserCircleIcon";
import type { CreateItem } from "../_kit/create-items";
import { CreateMenu } from "./CreateMenu";
import { Navigation } from "./Navigation";
import { OperationShortcuts, type ShortcutSpace } from "./OperationShortcuts";
import { FavoriteToggle, RecentTracker } from "./PinnedPages";
import { useDismissibleMenu } from "./use-dismissible-menu";

// El marco de la Operación (ADR-159, con los patrones de escritorio de ADR-167). Desde 1280 px la barra
// lateral se recoge a pedido, y así queda en ese navegador; entre 1024 y 1279 px es un riel de iconos;
// por debajo, el menú vive en el cajón.

const COLLAPSED_KEY = "oe.operacion.barra";
const MID_WIDTH = "(min-width: 64rem) and (max-width: 79.999rem)";

function subscribeMidWidth(onChange: () => void): () => void {
  const query = window.matchMedia(MID_WIDTH);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "recogida";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    if (collapsed) window.localStorage.setItem(COLLAPSED_KEY, "recogida");
    else window.localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // Sin almacenamiento, la barra solo vuelve a abrirse al recargar.
  }
}

function CollapseButton({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const [recoger, mostrar] = tList("T-5042");
  return (
    <button
      type="button"
      className="admin-collapse"
      aria-label={collapsed ? mostrar : recoger}
      title={collapsed ? mostrar : recoger}
      onClick={onToggle}
    >
      {collapsed ? (
        <LayoutSidebarLeftExpandIcon size={18} />
      ) : (
        <LayoutSidebarLeftCollapseIcon size={18} />
      )}
    </button>
  );
}

function AccountMenu({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useDismissibleMenu(menu, { escapeNeedsFocus: true });
  useEffect(() => {
    if (pathname) menu.current?.removeAttribute("open");
  }, [pathname]);
  return (
    <details className="admin-account" ref={menu}>
      <summary>
        <UserCircleIcon size={18} className="admin-account-icon" />
        <span className="admin-account-label">{t("T-1403")}</span>
        <ChevronDownIcon />
      </summary>
      <div className="admin-account-menu">{children}</div>
    </details>
  );
}

/** G y una letra: la Mesa, el Inicio y el primer destino de cada espacio que el actor ve. */
function shortcutSpaces(groups: AdminNavGroup[], showHome: boolean): ShortcutSpace[] {
  return [
    { key: SPACE_KEYS.mesa, href: "/admin/mesa", label: t("T-5044") },
    ...(showHome ? [{ key: SPACE_KEYS.inicio, href: "/admin", label: t("T-4929") }] : []),
    { key: SPACE_KEYS.calendario, href: "/admin/calendario", label: tList("T-4918")[0] },
    ...groups.flatMap((group) => {
      const first = group.items[0];
      return group.icon && first
        ? [{ key: SPACE_KEYS[group.icon], href: first.href, label: group.label }]
        : [];
    }),
  ];
}

export function AdminShell({
  groups,
  showHome,
  children,
  desk,
  search,
  theme,
  account,
  createItems,
}: {
  groups: AdminNavGroup[];
  showHome: boolean;
  children: ReactNode;
  /** Lo que el actor puede crear, dentro de su alcance (ADR-167). */
  createItems: CreateItem[];
  /** El contador de la Mesa, que llega en streaming desde el servidor. */
  desk: ReactNode;
  search: ReactNode;
  theme: ReactNode;
  account: ReactNode;
}) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerSpace, setDrawerSpace] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const midWidth = useSyncExternalStore(
    subscribeMidWidth,
    () => window.matchMedia(MID_WIDTH).matches,
    () => false,
  );
  const rail = collapsed || midWidth;

  useEffect(() => {
    setCollapsed(readCollapsed());
  }, []);
  function openDrawer(space: string | null) {
    setDrawerSpace(space);
    drawer.current?.showModal();
    setMenuOpen(true);
  }
  function closeMenu() {
    drawer.current?.close();
  }
  useEffect(() => {
    if (pathname) drawer.current?.close();
  }, [pathname]);

  return (
    <AdminFormDrafts>
      <div
        className="admin-shell fondo-sobrio"
        data-densidad="escritorio"
        data-capa="funcional"
        data-barra={collapsed ? "recogida" : undefined}
      >
        <a href="#admin-content" className="admin-skip-link">
          {t("T-1404")}
        </a>
        <aside className="admin-sidebar">
          <div className="admin-brand">
            <Link href="/admin" className="admin-brand-name">
              <strong>{t("T-236")}</strong>
              <span>{t("T-5043")}</span>
            </Link>
            <CollapseButton
              collapsed={collapsed}
              onToggle={() => {
                writeCollapsed(!collapsed);
                setCollapsed(!collapsed);
              }}
            />
          </div>
          <Navigation
            key={pathname}
            groups={groups}
            showHome={showHome}
            rail={rail}
            onOpenSpace={openDrawer}
          />
        </aside>
        <div className="admin-workspace">
          <header className="admin-topbar">
            <button
              type="button"
              className="admin-menu-button"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => openDrawer(null)}
            >
              <Menu2Icon size={18} />
              <span className="max-md:sr-only">{t("T-1402")}</span>
            </button>
            <span className="admin-topbar-label">{t("T-236")}</span>
            <div className="admin-utilities">
              <CreateMenu items={createItems} label={t("T-4897")} />
              <FavoriteToggle />
              {desk}
              <AreaSwitch to="member" />
              {search}
              {theme}
              <AccountMenu>{account}</AccountMenu>
            </div>
          </header>
          <main id="admin-content" tabIndex={-1} className="admin-content">
            {children}
          </main>
          <OperationShortcuts spaces={shortcutSpaces(groups, showHome)} />
          <RecentTracker />
        </div>
        <dialog
          ref={drawer}
          className="admin-drawer fondo-sobrio"
          aria-labelledby="admin-menu-title"
          onClose={() => setMenuOpen(false)}
        >
          <header className="admin-drawer-header">
            <span id="admin-menu-title">{t("T-236")}</span>
            <button type="button" onClick={closeMenu}>
              {t("T-291")}
            </button>
          </header>
          {menuOpen ? (
            <Navigation
              key={`${pathname}-${drawerSpace ?? ""}`}
              groups={groups}
              showHome={showHome}
              initialOpen={drawerSpace}
              onNavigate={closeMenu}
              fieldMode
            />
          ) : null}
        </dialog>
      </div>
    </AdminFormDrafts>
  );
}
