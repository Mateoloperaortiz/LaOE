import { adminAreaRoles } from "@/app/_authz/admin-area";
import { operationNavigation } from "@/app/admin/_kit/role-navigation";
import type { Actor } from "@/modules/identity";
import { t, tList } from "@/shared/copy";
import { activeHref } from "@/shared/lib/active-href";
import { isUnder } from "@/shared/lib/internal-path";
import { link, type MobileScreen } from "./model";

/** Las herramientas de escritorio conservan su destino y vuelven a verificar la sesión web. */
export async function operationScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (!isUnder(url.pathname, "/admin")) return null;
  const roles = await adminAreaRoles(actor);
  if (!roles.any) return null;
  const groups = operationNavigation(roles);
  const shared = [
    { href: "/admin/campo", label: tList("T-4909")[0] },
    { href: "/admin/mesa", label: t("T-5044") },
    { href: "/admin/calendario", label: tList("T-4918")[0] },
  ];
  if (url.pathname === "/admin")
    return {
      title: t("T-236"),
      sections: [
        { id: "today", rows: shared.map((item) => link(item.href, item.label)) },
        ...groups.map((group) => ({
          id: group.id,
          title: group.label,
          rows: group.items.map((item) => link(item.href, item.label)),
        })),
      ],
    };
  // Estos destinos los autoriza su dominio. Un resultado vacío debe conservar el 404.
  if (
    url.pathname === "/admin/campo" ||
    url.pathname === "/admin/solicitudes" ||
    url.pathname === "/admin/inventario/entregas" ||
    /^\/admin\/the-games\/[^/]+\/juez$/.test(url.pathname) ||
    /^\/admin\/ocasiones\/[a-z0-9-]+(?:\/anfitrion)?$/.test(url.pathname)
  )
    return null;
  const candidates = [...shared, ...groups.flatMap((group) => group.items)];
  const href = activeHref(
    url.pathname,
    candidates.map((item) => item.href),
    "/admin",
  );
  const target = candidates.find((item) => item.href === href);
  if (!target) return null;
  return {
    title: target.label,
    sections: [
      { id: "browser", rows: [{ ...link(url.pathname + url.search, t("T-5224")), browser: true }] },
    ],
  };
}
