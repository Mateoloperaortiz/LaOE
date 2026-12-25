"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { trapFocus } from "@/app/_ui/trap-focus";
import { LogoOE, ThemeToggle } from "@/shared/brand";
import { t, tList } from "@/shared/copy/client";
import { isUnder } from "@/shared/lib/internal-path";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Menu2Icon } from "@/shared/ui/icons/Menu2Icon";

type Destination = { name: string; href: string };

/** El diálogo del menú: se cierra al cambiar de pantalla o al llegar al ancho de escritorio. */
function useMenuDialog(pathname: string) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // También cierra al volver/avanzar en el historial mientras el menú está abierto.
    if (pathname) dialog.current?.close();
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const change = () => {
      if (desktop.matches) dialog.current?.close();
    };
    desktop.addEventListener("change", change);
    return () => desktop.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return { dialog, open, setOpen };
}

export function PublicHeader({ destinations }: { destinations: Destination[] }) {
  const pathname = usePathname();
  const trigger = useRef<HTMLButtonElement>(null);
  const { dialog, open, setOpen } = useMenuDialog(pathname);
  const dialogId = useId();
  const titleId = useId();
  const themes = tList("T-034");
  const active = destinations
    .filter(({ href }) => pathname === href || (href !== "/" && isUnder(pathname, href)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  function closeMenu() {
    dialog.current?.close();
  }

  function navigation(className: string, onNavigate?: () => void) {
    return (
      <nav aria-label={t("T-1540")} className={className}>
        {destinations.map(({ name, href }) => (
          <Link
            key={href}
            href={href}
            aria-current={href === active ? "page" : undefined}
            {...(onNavigate ? { onNavigate } : {})}
            className="portal-nav-link"
          >
            {name}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <header className="portal-header">
      <div className="portal-header-inner">
        <Link href="/" className="portal-logo text-titulo" aria-label={destinations[0]?.name}>
          <LogoOE height={64} />
        </Link>
        {navigation("portal-desktop-links")}
        <div className="portal-header-actions">
          <Link
            href="/ingresar"
            className="boton-secundario portal-member-link"
            aria-label={t("T-004")}
          >
            <span className="portal-member-short">{t("T-1549")}</span>
            <span className="portal-member-full">{t("T-004")}</span>
          </Link>
          <span className="portal-desktop-theme">
            <ThemeToggle labels={themes} />
          </span>
          <button
            ref={trigger}
            type="button"
            className="boton-secundario portal-menu-trigger"
            aria-expanded={open}
            aria-controls={dialogId}
            aria-haspopup="dialog"
            onClick={() => {
              dialog.current?.showModal();
              setOpen(true);
              dialog.current?.querySelector<HTMLElement>("[aria-current='page']")?.focus();
            }}
          >
            <Menu2Icon size={20} />
            {t("T-1541")}
          </button>
        </div>
      </div>
      <dialog
        ref={dialog}
        id={dialogId}
        aria-labelledby={titleId}
        className="portal-menu textura-granito"
        onClose={() => {
          setOpen(false);
          if (trigger.current?.getClientRects().length) trigger.current.focus();
        }}
        onKeyDown={(event) => trapFocus(event, "a[href], button:not([disabled])")}
      >
        <div className="portal-menu-heading">
          <h2 id={titleId}>{t("T-1540")}</h2>
          <button type="button" className="boton-secundario" onClick={closeMenu}>
            {t("T-1542")}
          </button>
        </div>
        {navigation("portal-mobile-links", closeMenu)}
        <div className="portal-menu-footer">
          <Link href="/ingresar" className="boton-secundario" onNavigate={closeMenu}>
            {t("T-004")}
          </Link>
          <ThemeToggle labels={themes} />
        </div>
      </dialog>
    </header>
  );
}
