import { LogoOE } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ContactItem, publicContacts } from "./_ui/ContactItem";
import { PublicHeader } from "./_ui/PublicHeader";
import "./portal.css";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  const [home, about, announcements, events, committees, join] = tList("T-038");
  const destinations = [
    { name: home, href: "/" },
    { name: about, href: "/la-oe" },
    { name: announcements, href: "/cartelera" },
    { name: events, href: "/eventos" },
    { name: committees, href: "/comites" },
    { name: join, href: "/unirse" },
  ];
  return (
    // El portal es capa de marca (ADR-158): conserva la línea gráfica del manual y lo declara.
    <div className="portal-shell" data-capa="marca">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-oe-yellow focus:px-4 focus:py-2 focus:text-oe-navy"
      >
        {t("T-035")}
      </a>
      <PublicHeader destinations={destinations} />
      <main id="contenido" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <footer className="portal-footer">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div className="text-titulo">
            <LogoOE height={96} />
          </div>
          <div className="flex flex-col gap-2 text-sm text-tinta-suave">
            <p className="eyebrow text-titulo">{t("T-031")}</p>
            <p>
              {publicContacts().map((item, index) => (
                <span key={item}>
                  {index > 0 ? " · " : null}
                  <ContactItem value={item} />
                </span>
              ))}
            </p>
            <p>
              <Link href="/privacidad">{t("T-319")}</Link>
              {" · "}
              <a href="/api/ics/publico.ics">{t("T-320")}</a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
