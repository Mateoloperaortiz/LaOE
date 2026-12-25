import { Suspense } from "react";
import { SignOutForm } from "@/modules/identity/components/SignOutForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import "./admin.css";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { CommandPalette } from "@/shared/admin-kit";
import { ThemeToggle } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AdminShell } from "./_components/AdminShell";
import { DeskCounter, DeskLink } from "./_components/DeskCounter";
import { hasPanorama } from "./_components/Panorama";
import { createItemsFor } from "./_kit/create-items";
import { operationNavigation } from "./_kit/role-navigation";

// Administración: ADMIN completo; un líder de comité, la dirección de un comité por sus cargos
// (ADR-058), un líder o evaluador de grupo y la junta entran con la navegación recortada a lo suyo
// (ADR-035 regla 15, ADR-036 regla 10) y cada página que no es de su rol vuelve a exigir ADMIN.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const roles = await requireAdminAreaRoles("/admin");
  const [temaOscuro, temaClaro] = tList("T-034");
  const [persona, comite, ocasion, organizacion] = tList("T-290");
  const groups = operationNavigation(roles);
  // La paleta busca los destinos del actor en el navegador, la Mesa incluida (ADR-190 regla 2).
  const destinations = [
    ...(hasPanorama(roles) ? [{ href: "/admin", label: t("T-4929"), space: null }] : []),
    { href: "/admin/mesa", label: t("T-5044"), space: null },
    { href: "/admin/calendario", label: tList("T-4918")[0] ?? "", space: null },
    ...groups.flatMap((group) =>
      group.items.map((item) => ({ href: item.href, label: item.label, space: group.label })),
    ),
  ].map((item) => ({
    type: "destination",
    id: item.href,
    title: item.label,
    subtitle: item.space,
    href: item.href,
  }));
  // Lo que puede crear: el menú «Crear» y, en la paleta, las mismas entradas como acciones (ADR-167).
  const createItems = createItemsFor(roles);
  const actions = createItems.map((item) => ({
    type: "action",
    id: `crear:${item.href}`,
    title: item.href.startsWith("/admin/personas/activacion")
      ? item.label
      : t("T-4899", { cosa: item.label }),
    subtitle: null,
    href: item.href,
  }));
  return (
    <AdminShell
      groups={groups}
      showHome={hasPanorama(roles)}
      createItems={createItems}
      desk={
        <Suspense fallback={<DeskLink total={null} />}>
          <DeskCounter />
        </Suspense>
      }
      search={
        <CommandPalette
          endpoint="/api/admin/buscar"
          destinations={[...destinations, ...actions]}
          labels={{
            open: t("T-299"),
            placeholder: t("T-264"),
            empty: t("T-256"),
            close: t("T-291"),
            types: {
              destination: t("T-5063"),
              action: t("T-4901"),
              person: persona,
              committee: comite,
              occasion: ocasion,
              organization: organizacion,
            },
          }}
        />
      }
      theme={<ThemeToggle etiquetas={[temaOscuro, temaClaro]} />}
      account={
        <>
          <Link href="/app">{t("T-004")}</Link>
          <SignOutForm>
            <button type="submit">{t("T-231")}</button>
          </SignOutForm>
        </>
      }
    >
      {children}
    </AdminShell>
  );
}
