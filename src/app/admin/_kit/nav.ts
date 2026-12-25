import type { AdminSpaceIcon } from "@/shared/admin-kit/navigation";
import { t, tList } from "@/shared/copy";

// Navegación de la Operación, por espacios (ADR-159). Cada destino aparece una vez; ADMIN los ve todos y
// los demás roles, los suyos en su espacio.

interface AdminNavItem {
  href: string;
  label: string;
}

interface AdminNavGroup {
  label: string;
  icon: AdminSpaceIcon;
  items: AdminNavItem[];
}

export function adminNavGroups(): AdminNavGroup[] {
  const [committees] = tList("T-261");
  const [terms] = tList("T-262");
  const [permissions] = tList("T-263");
  const [pages] = tList("T-330");
  const [announcements] = tList("T-331");
  const [media] = tList("T-334");
  const [events] = tList("T-332");
  const [people, importRoster, roles, tags, tasks, segments, documents, imports] = tList("T-509");
  const [occasions, ledger, rankings, assemblies, closing, alias] = tList("T-561");
  const [rules, groups, evaluations, compliance, permanenceClosing, board] = tList("T-708");
  const [forms, pipelines, organizations, requests, calls] = tList("T-908");
  const [templates, campaigns, messages] = tList("T-1172");
  const gamification = tList("T-2404");
  const [
    peopleSpace,
    committeesSpace,
    admissionSpace,
    communicationSpace,
    participationSpace,
    permanenceSpace,
    financeSpace,
    macroeventsSpace,
    boardSpace,
    systemSpace,
  ] = tList("T-5040");
  return [
    {
      label: peopleSpace,
      icon: "personas",
      items: [
        { href: "/admin/personas", label: people },
        { href: "/admin/personas/activacion", label: t("T-2128") },
        { href: "/admin/personas/padrinos", label: tList("T-5017")[0] },
        { href: "/admin/personas/importar", label: importRoster },
        { href: "/admin/tareas", label: tasks },
        { href: "/admin/solicitudes", label: requests },
        { href: "/admin/cargos", label: roles },
        { href: "/admin/segmentos", label: segments },
        { href: "/admin/etiquetas", label: tags },
      ],
    },
    {
      label: committeesSpace,
      icon: "comites",
      items: [{ href: "/admin/comites", label: committees }],
    },
    {
      label: admissionSpace,
      icon: "admision",
      items: [
        { href: "/admin/formularios", label: forms },
        { href: "/admin/pipelines", label: pipelines },
        { href: "/admin/convocatorias", label: calls },
        { href: "/admin/organizaciones", label: organizations },
        { href: "/admin/oportunidades", label: tList("T-5023")[0] },
      ],
    },
    {
      label: communicationSpace,
      icon: "comunicacion",
      items: [
        { href: "/admin/campanas", label: campaigns },
        { href: "/admin/plantillas", label: templates },
        { href: "/admin/mensajes", label: messages },
        { href: "/admin/cartelera", label: announcements },
        { href: "/admin/paginas", label: pages },
        { href: "/admin/medios", label: media },
        { href: "/admin/documentos", label: documents },
      ],
    },
    {
      label: participationSpace,
      icon: "participacion",
      items: [
        { href: "/admin/ocasiones", label: occasions },
        { href: "/admin/asambleas", label: assemblies },
        { href: "/admin/ledger", label: ledger },
        { href: "/admin/rankings", label: rankings },
        { href: "/admin/cierre", label: closing },
        { href: "/admin/gamificacion", label: gamification[0] },
        { href: "/admin/gamificacion/retos", label: gamification[1] },
        { href: "/admin/gamificacion/revision", label: gamification[2] },
        { href: "/admin/gamificacion/campanas", label: gamification[3] },
        { href: "/admin/gamificacion/insignias", label: gamification[4] },
        { href: "/admin/gamificacion/limites", label: gamification[5] },
        { href: "/admin/gamificacion/metas", label: tList("T-4986")[0] },
        { href: "/admin/gamificacion/recompensas", label: tList("T-4988")[0] },
        { href: "/admin/gamificacion/entregas", label: tList("T-4990")[0] },
      ],
    },
    {
      label: permanenceSpace,
      icon: "permanencia",
      items: [
        { href: "/admin/permanencia/reglas", label: rules },
        { href: "/admin/permanencia/grupos", label: groups },
        { href: "/admin/permanencia/evaluaciones", label: evaluations },
        { href: "/admin/permanencia/cumplimiento", label: compliance },
        { href: "/admin/permanencia/cierre", label: permanenceClosing },
      ],
    },
    {
      label: financeSpace,
      icon: "finanzas",
      items: [
        { href: "/admin/cotizaciones", label: t("T-5660") },
        { href: "/admin/presupuestos", label: tList("T-2200")[0] },
        // Solo lo ve quien maneja el inventario, ni siquiera ADMIN: lo filtra `operationNavigation`.
        { href: "/admin/inventario", label: t("T-4300") },
      ],
    },
    {
      label: macroeventsSpace,
      icon: "macroeventos",
      items: [
        { href: "/admin/macroeventos", label: t("T-2344") },
        { href: "/admin/the-games", label: t("T-2763") },
        { href: "/admin/eventos", label: events },
      ],
    },
    {
      label: boardSpace,
      icon: "junta",
      items: [
        { href: "/admin/junta", label: board },
        { href: "/admin/junta/composicion", label: tList("T-5082")[0] },
        { href: "/admin/avales", label: tList("T-5092")[0] },
        { href: "/admin/faltas", label: tList("T-5099")[0] },
        { href: "/admin/calendario/junta", label: tList("T-5115")[0] },
        { href: "/admin/terminos", label: terms },
        { href: "/admin/permisos", label: permissions },
        { href: "/admin/horario-preferencial", label: tList("T-2323")[0] },
      ],
    },
    {
      label: systemSpace,
      icon: "sistema",
      items: [
        { href: "/admin/sistema/politica", label: t("T-1180") },
        { href: "/admin/sistema/importaciones", label: imports },
        { href: "/admin/sistema/jobs", label: t("T-241") },
        { href: "/admin/sistema/alias", label: alias },
      ],
    },
  ];
}
